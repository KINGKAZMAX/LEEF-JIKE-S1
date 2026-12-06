// SPDX-License-Identifier: Apache-2.0
#include "app_sound.h"

#include <stddef.h>
#include <stdint.h>
#include <stdlib.h>

#include "bsp/esp_mosaico.h"
#include "esp_codec_dev.h"
#include "esp_heap_caps.h"
#include "esp_log.h"
#include "freertos/FreeRTOS.h"
#include "freertos/queue.h"
#include "freertos/task.h"

extern const uint8_t _binary_wake_pcm_start[];
extern const uint8_t _binary_wake_pcm_end[];
extern const uint8_t _binary_saved_pcm_start[];
extern const uint8_t _binary_saved_pcm_end[];
extern const uint8_t _binary_found_pcm_start[];
extern const uint8_t _binary_found_pcm_end[];

static const char *TAG = "leef_sound";
static QueueHandle_t s_queue;
static esp_codec_dev_handle_t s_speaker;

typedef struct {
    leef_sound_t kind;
    uint8_t *owned_pcm;
    size_t bytes;
} sound_item_t;

static void playback_task(void *arg)
{
    (void)arg;
    for (;;) {
        sound_item_t item;
        if (xQueueReceive(s_queue, &item, portMAX_DELAY) != pdTRUE) continue;
        const uint8_t *data;
        size_t size;
        if (item.owned_pcm) {
            data = item.owned_pcm;
            size = item.bytes;
        } else switch (item.kind) {
        case LEEF_SOUND_WAKE:
            data = _binary_wake_pcm_start;
            size = _binary_wake_pcm_end - data;
            break;
        case LEEF_SOUND_SAVED:
            data = _binary_saved_pcm_start;
            size = _binary_saved_pcm_end - data;
            break;
        case LEEF_SOUND_FOUND:
            data = _binary_found_pcm_start;
            size = _binary_found_pcm_end - data;
            break;
        default: continue;
        }
        size_t played = 0;
        for (size_t offset = 0; offset < size;) {
            size_t count = size - offset;
            if (count > 2048) count = 2048;
            if (esp_codec_dev_write(s_speaker, (void *)(data + offset), (int)count) !=
                ESP_CODEC_DEV_OK) {
                ESP_LOGE(TAG, "speaker write failed");
                break;
            }
            offset += count;
            played = offset;
        }
        ESP_LOGI(TAG, "playback %s bytes=%u/%u", played == size ? "complete" : "failed",
                 (unsigned)played, (unsigned)size);
        free(item.owned_pcm);
    }
}

esp_err_t app_sound_start(void)
{
    if (s_queue) return ESP_ERR_INVALID_STATE;
    s_speaker = bsp_audio_codec_speaker_init();
    if (!s_speaker) return ESP_FAIL;
    esp_codec_dev_sample_info_t sample = {
        .sample_rate = 16000, .bits_per_sample = 16, .channel = 1, .channel_mask = 0,
    };
    if (esp_codec_dev_open(s_speaker, &sample) != ESP_CODEC_DEV_OK) return ESP_FAIL;
    (void)esp_codec_dev_set_out_vol(s_speaker, 55);
    s_queue = xQueueCreate(8, sizeof(sound_item_t));
    if (!s_queue) return ESP_ERR_NO_MEM;
    if (xTaskCreatePinnedToCore(playback_task, "leef_speaker", 4096, NULL, 4,
                                NULL, 0) != pdPASS) {
        vQueueDelete(s_queue);
        s_queue = NULL;
        return ESP_ERR_NO_MEM;
    }
    ESP_LOGI(TAG, "speaker ready for spoken responses");
    return ESP_OK;
}

esp_err_t app_sound_post(leef_sound_t sound)
{
    if (!s_queue) return ESP_ERR_INVALID_STATE;
    if (sound < LEEF_SOUND_WAKE || sound > LEEF_SOUND_FOUND)
        return ESP_ERR_INVALID_ARG;
    sound_item_t item = {.kind = sound};
    return xQueueSend(s_queue, &item, 0) == pdTRUE ? ESP_OK : ESP_ERR_TIMEOUT;
}

esp_err_t app_sound_play_pcm24(const uint8_t *pcm, size_t bytes)
{
    if (!s_queue || !pcm || bytes < 6 || bytes > 1536000) return ESP_ERR_INVALID_ARG;
    size_t groups = bytes / 6;
    size_t output_bytes = groups * 4;
    uint8_t *output = heap_caps_malloc(output_bytes, MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT);
    if (!output) return ESP_ERR_NO_MEM;
    const int16_t *input_samples = (const int16_t *)pcm;
    int16_t *output_samples = (int16_t *)output;
    for (size_t i = 0; i < groups; ++i) {
        output_samples[i * 2] = input_samples[i * 3];
        output_samples[i * 2 + 1] =
            ((int32_t)input_samples[i * 3 + 1] + input_samples[i * 3 + 2]) / 2;
    }
    sound_item_t item = {.owned_pcm = output, .bytes = output_bytes};
    if (xQueueSend(s_queue, &item, pdMS_TO_TICKS(2000)) == pdTRUE) return ESP_OK;
    free(output);
    return ESP_ERR_TIMEOUT;
}
