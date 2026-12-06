// SPDX-License-Identifier: Apache-2.0
#include "app_voice.h"
#include "app_sound.h"
#include "app_qwen.h"

#include <stdint.h>
#include <stdlib.h>
#include <string.h>

#include "bsp/esp_mosaico.h"
#include "esp_afe_sr_iface.h"
#include "esp_afe_sr_models.h"
#include "esp_codec_dev.h"
#include "esp_heap_caps.h"
#include "esp_log.h"
#include "esp_partition.h"
#include "esp_wn_iface.h"
#include "esp_wn_models.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "model_path.h"

static const char *TAG = "leef_voice";

typedef struct {
    app_hello_handle_t controller;
    const esp_afe_sr_iface_t *afe;
    esp_afe_sr_data_t *data;
    esp_codec_dev_handle_t mic;
    srmodel_list_t *models;
    uint8_t *capture;
    size_t captured;
    size_t delay_bytes;
    int capture_state;
} voice_context_t;

static voice_context_t s_voice;

static void feed_task(void *arg)
{
    voice_context_t *voice = arg;
    const int chunk = voice->afe->get_feed_chunksize(voice->data);
    const int channels = voice->afe->get_feed_channel_num(voice->data);
    const size_t bytes = (size_t)chunk * (size_t)channels * sizeof(int16_t);
    int16_t *buffer = heap_caps_malloc(bytes, MALLOC_CAP_INTERNAL | MALLOC_CAP_8BIT);
    if (!buffer) {
        ESP_LOGE(TAG, "microphone buffer allocation failed");
        vTaskDelete(NULL);
        return;
    }
    for (;;) {
        if (esp_codec_dev_read(voice->mic, buffer, (int)bytes) == ESP_CODEC_DEV_OK) {
            voice->afe->feed(voice->data, buffer);
            int state = __atomic_load_n(&voice->capture_state, __ATOMIC_ACQUIRE);
            if (state == 1) {
                voice->captured = 0;
                voice->delay_bytes = 32000;
                __atomic_store_n(&voice->capture_state, 2, __ATOMIC_RELEASE);
            } else if (state == 2) {
                if (voice->delay_bytes) {
                    voice->delay_bytes = voice->delay_bytes > bytes ? voice->delay_bytes - bytes : 0;
                } else if (voice->capture) {
                    size_t take = bytes;
                    if (take > 160000 - voice->captured) take = 160000 - voice->captured;
                    memcpy(voice->capture + voice->captured, buffer, take);
                    voice->captured += take;
                    if (voice->captured == 160000) {
                        if (app_qwen_submit_audio(voice->capture, voice->captured) != ESP_OK)
                            free(voice->capture);
                        voice->capture = heap_caps_malloc(160000, MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT);
                        __atomic_store_n(&voice->capture_state, 0, __ATOMIC_RELEASE);
                    }
                }
            }
        } else
            vTaskDelay(pdMS_TO_TICKS(20));
    }
}

static void detect_task(void *arg)
{
    voice_context_t *voice = arg;
    for (;;) {
        afe_fetch_result_t *result = voice->afe->fetch(voice->data);
        if (!result || result->ret_value != ESP_OK) continue;
        if (result->wakeup_state == WAKENET_DETECTED) {
            ESP_LOGI(TAG, "board microphone detected Hi,乐鑫");
            app_hello_post_event(voice->controller, LEEF_EVENT_WAKE);
            (void)app_sound_post(LEEF_SOUND_WAKE);
            if (app_qwen_ready() && voice->capture) {
                int idle = 0;
                (void)__atomic_compare_exchange_n(&voice->capture_state, &idle, 1,
                                                  false, __ATOMIC_ACQ_REL, __ATOMIC_ACQUIRE);
            }
            voice->afe->enable_wakenet(voice->data);
        }
    }
}

esp_err_t app_voice_start(app_hello_handle_t controller)
{
    if (!controller) return ESP_ERR_INVALID_ARG;
    const esp_partition_t *model_partition = esp_partition_find_first(
        ESP_PARTITION_TYPE_DATA, ESP_PARTITION_SUBTYPE_DATA_SPIFFS, "model");
    uint8_t model_header[16] = {0};
    if (!model_partition ||
        esp_partition_read(model_partition, 0, model_header, sizeof(model_header)) != ESP_OK ||
        model_header[0] != 1 || model_header[1] != 0 ||
        memcmp(model_header + 4, "wn9_hilexin", 11) != 0) {
        ESP_LOGE(TAG, "wake model missing or invalid; voice disabled");
        return ESP_ERR_NOT_FOUND;
    }
    voice_context_t *voice = &s_voice;
    voice->controller = controller;
    if (app_qwen_ready())
        voice->capture = heap_caps_malloc(160000, MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT);
    voice->mic = bsp_audio_codec_microphone_init();
    if (!voice->mic) return ESP_FAIL;
    esp_codec_dev_sample_info_t sample = {
        .sample_rate = 16000, .bits_per_sample = 16, .channel = 1, .channel_mask = 0,
    };
    if (esp_codec_dev_open(voice->mic, &sample) != ESP_CODEC_DEV_OK) return ESP_FAIL;
    (void)esp_codec_dev_set_in_gain(voice->mic, 30.0f);
    voice->models = esp_srmodel_init("model");
    if (!voice->models) return ESP_ERR_NOT_FOUND;
    char *name = esp_srmodel_filter(voice->models, ESP_WN_PREFIX, "hilexin");
    if (!name) return ESP_ERR_NOT_FOUND;
    afe_config_t *config = afe_config_init("M", voice->models, AFE_TYPE_SR, AFE_MODE_LOW_COST);
    if (!config) return ESP_ERR_NO_MEM;
    config->aec_init = false;
    config->se_init = false;
    config->ns_init = false;
    config->vad_init = true;
    config->wakenet_init = true;
    config->wakenet_model_name = name;
    config->wakenet_mode = DET_MODE_95;
    config->agc_init = true;
    voice->afe = esp_afe_handle_from_config(config);
    if (voice->afe) voice->data = voice->afe->create_from_config(config);
    afe_config_free(config);
    if (!voice->data) return ESP_FAIL;
    if (xTaskCreatePinnedToCore(feed_task, "leef_mic", 6 * 1024, voice, 5, NULL, 0) != pdPASS)
        return ESP_ERR_NO_MEM;
    if (xTaskCreatePinnedToCore(detect_task, "leef_wake", 8 * 1024, voice, 5, NULL, 1) != pdPASS)
        return ESP_ERR_NO_MEM;
    ESP_LOGI(TAG, "board microphone listening for Hi,乐鑫");
    return ESP_OK;
}
