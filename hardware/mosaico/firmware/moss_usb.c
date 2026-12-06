#include "moss_usb.h"

#include <stdlib.h>
#include <string.h>

#include "app_sound.h"
#include "esp_heap_caps.h"
#include "esp_iris.h"
#include "esp_log.h"
#include "esp_timer.h"
#include "freertos/FreeRTOS.h"
#include "freertos/semphr.h"

enum {
    STATUS, READ_AUDIO, BEGIN_REPLY, WRITE_REPLY, PLAY_REPLY, FAIL_TURN,
    VOICE_SERVICE = 0x4c45,
    VOICE_METHOD = 11,
    CHUNK_BYTES = 1536,
    CAPTURE_BYTES = 5 * 16000 * 2,
    MAX_REPLY_BYTES = 20 * 24000 * 2,
    CAPTION_BYTES = 72,
};

static const char *TAG = "leef_moss";
static SemaphoreHandle_t mutex;
static uint32_t last_id;
static int64_t bridge_until;
static int64_t playing_until;
static struct {
    uint32_t id;
    int64_t expires;
    uint8_t *capture;
    size_t capture_bytes;
    uint8_t *reply;
    size_t reply_bytes;
    size_t written;
} turn;

static uint32_t word_at(const uint8_t *data)
{
    return data[0] | ((uint32_t)data[1] << 8) | ((uint32_t)data[2] << 16) |
           ((uint32_t)data[3] << 24);
}

static void put_word(uint8_t *out, uint32_t value)
{
    for (unsigned i = 0; i < 4; ++i) out[i] = (uint8_t)(value >> (8 * i));
}

static void clear_turn(void)
{
    free(turn.capture);
    free(turn.reply);
    memset(&turn, 0, sizeof(turn));
}

static void expire_turn(int64_t now)
{
    if (turn.capture && now >= turn.expires) clear_turn();
}

esp_err_t moss_usb_ready(void)
{
    if (!mutex || xSemaphoreTake(mutex, 0) != pdTRUE) return ESP_ERR_INVALID_STATE;
    int64_t now = esp_timer_get_time();
    expire_turn(now);
    esp_err_t result = ESP_OK;
    if (now >= bridge_until) result = ESP_ERR_NOT_FOUND;
    else if (turn.capture || now < playing_until) result = ESP_ERR_INVALID_STATE;
    xSemaphoreGive(mutex);
    return result;
}

esp_err_t moss_usb_publish(const uint8_t *pcm, size_t bytes)
{
    if (!pcm || bytes < 2 || bytes > CAPTURE_BYTES || (bytes % 2)) return ESP_ERR_INVALID_ARG;
    if (!mutex || xSemaphoreTake(mutex, pdMS_TO_TICKS(100)) != pdTRUE)
        return ESP_ERR_INVALID_STATE;
    int64_t now = esp_timer_get_time();
    expire_turn(now);
    esp_err_t result = ESP_ERR_INVALID_STATE;
    if (!turn.capture && now < bridge_until) {
        turn.capture = heap_caps_malloc(bytes, MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT);
        if (turn.capture) {
            memcpy(turn.capture, pcm, bytes);
            turn.capture_bytes = bytes;
            if (++last_id == 0) ++last_id;
            turn.id = last_id;
            turn.expires = now + 90000000;
            ESP_LOGI(TAG, "MOSS capture ready, turn=%lu", (unsigned long)turn.id);
        }
        result = turn.capture ? ESP_OK : ESP_ERR_NO_MEM;
    }
    xSemaphoreGive(mutex);
    return result;
}

static esp_err_t voice_rpc(const esp_iris_rpc_request_t *request, uint8_t *out,
                           size_t capacity, size_t *out_size, void *context)
{
    if (!request->payload_size) return ESP_ERR_INVALID_ARG;
    const uint8_t *data = request->payload;
    const size_t size = request->payload_size;
    *out_size = 0;
    if (xSemaphoreTake(mutex, pdMS_TO_TICKS(200)) != pdTRUE) return ESP_ERR_TIMEOUT;
    int64_t now = esp_timer_get_time();
    expire_turn(now);
    esp_err_t result = ESP_ERR_INVALID_ARG;

    if (data[0] == STATUS && size == 1 && capacity >= 9) {
        bridge_until = now + 3000000;
        out[0] = 1;
        put_word(out + 1, turn.id);
        put_word(out + 5, turn.capture ? (uint32_t)turn.capture_bytes : 0);
        *out_size = 9;
        result = ESP_OK;
    } else if (size >= 5 && turn.capture && word_at(data + 1) == turn.id) {
        uint32_t value = size >= 9 ? word_at(data + 5) : 0;
        switch (data[0]) {
        case READ_AUDIO:
            if (size == 9 && value < turn.capture_bytes) {
                size_t count = turn.capture_bytes - value;
                if (count > CHUNK_BYTES) count = CHUNK_BYTES;
                if (count <= capacity) {
                    memcpy(out, turn.capture + value, count);
                    *out_size = count;
                    result = ESP_OK;
                }
            }
            break;
        case BEGIN_REPLY:
            if (size == 9 && !turn.reply && value >= 6 && value <= MAX_REPLY_BYTES &&
                    (value % 2) == 0) {
                turn.reply = heap_caps_malloc(value, MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT);
                turn.reply_bytes = turn.reply ? value : 0;
                result = turn.reply ? ESP_OK : ESP_ERR_NO_MEM;
            }
            break;
        case WRITE_REPLY:
            if (size > 9 && size - 9 <= CHUNK_BYTES && turn.reply &&
                    value == turn.written && size - 9 <= turn.reply_bytes - turn.written) {
                memcpy(turn.reply + value, data + 9, size - 9);
                turn.written += size - 9;
                result = ESP_OK;
            }
            break;
        case PLAY_REPLY:
            if (size <= 5 + CAPTION_BYTES && turn.reply && turn.written == turn.reply_bytes) {
                char caption[CAPTION_BYTES + 1] = {0};
                memcpy(caption, data + 5, size - 5);
                result = app_sound_play_pcm24(turn.reply, turn.reply_bytes);
                if (result == ESP_OK) {
                    playing_until = esp_timer_get_time() + turn.reply_bytes * 1000000LL / 48000 + 500000;
                    if (caption[0]) app_hello_post_reply(context, caption);
                    ESP_LOGI(TAG, "MOSS reply queued, turn=%lu", (unsigned long)turn.id);
                    clear_turn();
                }
            }
            break;
        case FAIL_TURN:
            if (size == 5) {
                clear_turn();
                app_hello_post_reply(context, "语音连接失败，请重试");
                result = ESP_OK;
            }
            break;
        default:
            break;
        }
    }
    xSemaphoreGive(mutex);
    return result;
}

esp_err_t moss_usb_start(app_hello_handle_t controller)
{
    mutex = xSemaphoreCreateMutex();
    if (!mutex) return ESP_ERR_NO_MEM;
    esp_err_t result = esp_iris_rpc_register(VOICE_SERVICE, VOICE_METHOD, voice_rpc, controller);
    if (result != ESP_OK) {
        vSemaphoreDelete(mutex);
        mutex = NULL;
    }
    return result;
}
