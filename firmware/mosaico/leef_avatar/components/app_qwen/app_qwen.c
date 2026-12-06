// SPDX-License-Identifier: Apache-2.0
#include "app_qwen.h"

#include <stdbool.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>

#include "app_sound.h"
#include "cJSON.h"
#include "esp_crt_bundle.h"
#include "esp_heap_caps.h"
#include "esp_log.h"
#include "esp_netif.h"
#include "esp_websocket_client.h"
#include "freertos/FreeRTOS.h"
#include "freertos/queue.h"
#include "freertos/task.h"
#include "mbedtls/base64.h"
#include "mbedtls/ssl.h"
#include "mbedtls/x509_crt.h"
#include "nvs.h"

#define QWEN_URL "wss://llm-hv68a0yjxrh4kpif.cn-beijing.maas.aliyuncs.com/api-ws/v1/realtime?model=qwen3.8-omni-flash-realtime"
#define MAX_EVENT_BYTES 65536
#define MAX_AUDIO_BYTES (16000u * 2u * 8u)
#define EVENT_WAIT_MS 30000

static const char *TAG = "leef_qwen";

typedef struct { uint8_t *pcm; size_t bytes; } audio_job_t;
typedef struct { int kind; char *json; } server_event_t;

typedef struct {
    app_hello_handle_t controller;
    QueueHandle_t jobs;
    QueueHandle_t events;
    char key[257];
    char *partial;
    size_t partial_size;
    uint8_t *reply_audio;
    size_t reply_audio_bytes;
} qwen_context_t;

static qwen_context_t s_qwen;
static mbedtls_x509_crt s_trust_root;

static int verify_diagnostic(void *arg, mbedtls_x509_crt *cert, int depth, uint32_t *flags)
{
    (void)arg;
    (void)cert;
    ESP_LOGI(TAG, "certificate depth=%d flags=0x%lx epoch=%lld", depth,
             (unsigned long)*flags, (long long)time(NULL));
    return 0; /* Preserve flags: mbedTLS still rejects failed verification. */
}

static esp_err_t attach_qwen_root(void *configuration)
{
    mbedtls_ssl_config *config = configuration;
    mbedtls_ssl_conf_ca_chain(config, &s_trust_root, NULL);
    mbedtls_ssl_conf_verify(config, verify_diagnostic, NULL);
    return ESP_OK;
}

static void post_server_event(qwen_context_t *ctx, int kind, char *json)
{
    server_event_t event = {.kind = kind, .json = json};
    if (xQueueSend(ctx->events, &event, 0) != pdTRUE) free(json);
}

static void websocket_event(void *arg, esp_event_base_t base, int32_t id, void *data)
{
    (void)base;
    qwen_context_t *ctx = arg;
    if (id == WEBSOCKET_EVENT_DISCONNECTED || id == WEBSOCKET_EVENT_CLOSED ||
        id == WEBSOCKET_EVENT_ERROR) {
        post_server_event(ctx, -1, NULL);
        return;
    }
    if (id != WEBSOCKET_EVENT_DATA) return;
    esp_websocket_event_data_t *frame = data;
    if (!frame || frame->op_code == 0x2 || frame->payload_len <= 0 ||
        frame->payload_len > MAX_EVENT_BYTES || frame->payload_offset < 0 ||
        frame->data_len < 0 || frame->payload_offset + frame->data_len > frame->payload_len)
        return;
    if (frame->payload_offset == 0) {
        free(ctx->partial);
        ctx->partial = heap_caps_malloc((size_t)frame->payload_len + 1,
                                        MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT);
        ctx->partial_size = ctx->partial ? (size_t)frame->payload_len : 0;
    }
    if (!ctx->partial || ctx->partial_size != (size_t)frame->payload_len) return;
    memcpy(ctx->partial + frame->payload_offset, frame->data_ptr, frame->data_len);
    if (frame->payload_offset + frame->data_len == frame->payload_len) {
        ctx->partial[ctx->partial_size] = '\0';
        post_server_event(ctx, 1, ctx->partial);
        ctx->partial = NULL;
        ctx->partial_size = 0;
    }
}

static bool send_json(esp_websocket_client_handle_t ws, const char *json)
{
    size_t bytes = strlen(json);
    return esp_websocket_client_send_text(ws, json, (int)bytes,
                                         pdMS_TO_TICKS(5000)) == (int)bytes;
}

static bool wait_for(qwen_context_t *ctx, const char *wanted, unsigned timeout_ms,
                     char *reply, size_t reply_capacity)
{
    TickType_t deadline = xTaskGetTickCount() + pdMS_TO_TICKS(timeout_ms);
    for (;;) {
        TickType_t now = xTaskGetTickCount();
        if ((int32_t)(deadline - now) <= 0) return false;
        server_event_t event;
        if (xQueueReceive(ctx->events, &event, deadline - now) != pdTRUE) return false;
        if (event.kind < 0) {
            free(event.json);
            return false;
        }
        cJSON *root = cJSON_Parse(event.json);
        free(event.json);
        if (!root) continue;
        cJSON *type = cJSON_GetObjectItemCaseSensitive(root, "type");
        bool matched = cJSON_IsString(type) && strcmp(type->valuestring, wanted) == 0;
        if (cJSON_IsString(type) && strcmp(type->valuestring, "error") == 0) {
            cJSON *error = cJSON_GetObjectItemCaseSensitive(root, "error");
            cJSON *code = cJSON_GetObjectItemCaseSensitive(error, "code");
            cJSON *message = cJSON_GetObjectItemCaseSensitive(error, "message");
            ESP_LOGE(TAG, "Qwen returned error code: %s",
                     cJSON_IsString(code) ? code->valuestring : "unknown");
            if (cJSON_IsString(message)) ESP_LOGE(TAG, "Qwen error detail: %.200s", message->valuestring);
            cJSON_Delete(root);
            return false;
        }
        if (cJSON_IsString(type) &&
            (strcmp(type->valuestring, "response.audio_transcript.delta") == 0 ||
             strcmp(type->valuestring, "response.text.delta") == 0)) {
            cJSON *delta = cJSON_GetObjectItemCaseSensitive(root, "delta");
            if (cJSON_IsString(delta) && reply && reply_capacity > 1) {
                size_t used = strlen(reply);
                size_t available = reply_capacity - used - 1;
                strncat(reply, delta->valuestring, available);
            }
        } else if (cJSON_IsString(type) &&
                   strcmp(type->valuestring, "response.audio.delta") == 0) {
            cJSON *delta = cJSON_GetObjectItemCaseSensitive(root, "delta");
            if (cJSON_IsString(delta)) {
                size_t encoded = strlen(delta->valuestring);
                size_t capacity = encoded * 3 / 4 + 4;
                if (capacity <= 65536) {
                    uint8_t *pcm = heap_caps_malloc(capacity, MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT);
                    size_t decoded = 0;
                    if (pcm && mbedtls_base64_decode(pcm, capacity, &decoded,
                            (const unsigned char *)delta->valuestring, encoded) == 0) {
                        if (!ctx->reply_audio)
                            ctx->reply_audio = heap_caps_malloc(1536000, MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT);
                        if (ctx->reply_audio && ctx->reply_audio_bytes + decoded <= 1536000) {
                            memcpy(ctx->reply_audio + ctx->reply_audio_bytes, pcm, decoded);
                            ctx->reply_audio_bytes += decoded;
                        }
                    }
                    free(pcm);
                }
            }
        }
        cJSON_Delete(root);
        if (matched) return true;
    }
}

static bool send_audio(esp_websocket_client_handle_t ws, const uint8_t *pcm, size_t bytes)
{
    char *message = malloc(4400);
    if (!message) return false;
    const char *prefix = "{\"type\":\"input_audio_buffer.append\",\"audio\":\"";
    size_t prefix_len = strlen(prefix);
    bool okay = true;
    for (size_t offset = 0; offset < bytes; offset += 1600) {
        size_t count = bytes - offset;
        if (count > 1600) count = 1600;
        memcpy(message, prefix, prefix_len);
        size_t encoded = 0;
        if (mbedtls_base64_encode((unsigned char *)message + prefix_len,
                                  4400 - prefix_len - 3, &encoded,
                                  pcm + offset, count) != 0) { okay = false; break; }
        message[prefix_len + encoded] = '"';
        message[prefix_len + encoded + 1] = '}';
        size_t length = prefix_len + encoded + 2;
        message[length] = 0;
        cJSON *check = cJSON_Parse(message);
        if (!check) {
            ESP_LOGE(TAG, "outgoing audio JSON invalid");
            okay = false;
            break;
        }
        cJSON_Delete(check);
        if (esp_websocket_client_send_text(ws, message, (int)length,
                                           pdMS_TO_TICKS(5000)) != (int)length) {
            okay = false;
            ESP_LOGW(TAG, "audio upload stopped at %u/%u bytes", (unsigned)offset, (unsigned)bytes);
            break;
        }
        vTaskDelay(pdMS_TO_TICKS(50));
    }
    free(message);
    return okay;
}

static bool wait_for_network(void)
{
    for (int attempt = 0; attempt < 60; ++attempt) {
        esp_netif_t *netif = esp_netif_get_handle_from_ifkey("WIFI_STA_DEF");
        esp_netif_ip_info_t ip = {0};
        if (netif && esp_netif_get_ip_info(netif, &ip) == ESP_OK && ip.ip.addr != 0)
            return true;
        vTaskDelay(pdMS_TO_TICKS(500));
    }
    return false;
}

static void run_job(qwen_context_t *ctx, const audio_job_t *job)
{
    if (!wait_for_network()) {
        (void)app_hello_post_reply(ctx->controller, "请先连接 Wi-Fi");
        return;
    }
    char header[280];
    if (snprintf(header, sizeof(header), "Authorization: Bearer %s\r\n", ctx->key) >= sizeof(header))
        return;
    ESP_LOGI(TAG, "TLS start epoch=%lld internal=%u", (long long)time(NULL),
             (unsigned)heap_caps_get_free_size(MALLOC_CAP_INTERNAL));
    esp_websocket_client_config_t config = {
        .uri = QWEN_URL,
        .headers = header,
        .crt_bundle_attach = attach_qwen_root,
        .disable_auto_reconnect = true,
        .buffer_size = 4096,
        .task_stack = 8192,
        .network_timeout_ms = 15000,
    };
    esp_websocket_client_handle_t ws = esp_websocket_client_init(&config);
    if (!ws) return;
    (void)esp_websocket_register_events(ws, WEBSOCKET_EVENT_ANY, websocket_event, ctx);
    bool okay = esp_websocket_client_start(ws) == ESP_OK;
    if (okay) okay = wait_for(ctx, "session.created", EVENT_WAIT_MS, NULL, 0);
    static const char session[] =
        "{\"type\":\"session.update\",\"session\":{\"modalities\":[\"text\",\"audio\"],"
        "\"turn_detection\":null,\"audio\":{\"input\":{\"format\":{\"type\":\"pcm\","
        "\"sample_rate\":16000,\"sample_format\":\"s16le\",\"channels\":1,"
        "\"packing\":\"interleaved\",\"channel_layout\":\"mono\"}},"
        "\"output\":{\"voice\":\"longanlingxin\",\"format\":{\"type\":\"pcm\","
        "\"sample_rate\":24000}}}}}";
    if (okay) okay = send_json(ws, session);
    if (okay) okay = wait_for(ctx, "session.updated", EVENT_WAIT_MS, NULL, 0);
    if (okay) okay = send_audio(ws, job->pcm, job->bytes);
    if (!okay) (void)wait_for(ctx, "diagnostic_only", 1000, NULL, 0);
    if (okay) okay = send_json(ws, "{\"type\":\"input_audio_buffer.commit\"}");
    if (okay) okay = wait_for(ctx, "input_audio_buffer.committed", EVENT_WAIT_MS, NULL, 0);
    if (okay) okay = send_json(ws, "{\"type\":\"response.create\"}");
    char reply[256] = {0};
    if (okay) okay = wait_for(ctx, "response.done", 90000, reply, sizeof(reply));
    if (reply[0]) (void)app_hello_post_reply(ctx->controller, reply);
    else if (!okay) (void)app_hello_post_reply(ctx->controller, "千问暂时没有回应");
    if (ctx->reply_audio_bytes)
        (void)app_sound_play_pcm24(ctx->reply_audio, ctx->reply_audio_bytes);
    ESP_LOGI(TAG, "conversation %s, reply_bytes=%u audio_bytes=%u", okay ? "complete" : "failed",
             (unsigned)strlen(reply), (unsigned)ctx->reply_audio_bytes);
    free(ctx->reply_audio);
    ctx->reply_audio = NULL;
    ctx->reply_audio_bytes = 0;
    (void)esp_websocket_client_stop(ws);
    (void)esp_websocket_client_destroy(ws);
    free(ctx->partial);
    ctx->partial = NULL;
    ctx->partial_size = 0;
    server_event_t event;
    while (xQueueReceive(ctx->events, &event, 0) == pdTRUE) free(event.json);
    memset(header, 0, sizeof(header));
}

static void worker(void *arg)
{
    qwen_context_t *ctx = arg;
    for (;;) {
        audio_job_t job;
        if (xQueueReceive(ctx->jobs, &job, portMAX_DELAY) != pdTRUE) continue;
        (void)app_hello_post_reply(ctx->controller, "正在问千问…");
        run_job(ctx, &job);
        free(job.pcm);
    }
}

esp_err_t app_qwen_start(app_hello_handle_t controller)
{
    if (!controller || s_qwen.jobs) return ESP_ERR_INVALID_ARG;
    nvs_handle_t handle;
    esp_err_t err = nvs_open_from_partition("sysmeta", "shared", NVS_READONLY, &handle);
    if (err != ESP_OK) return err;
    size_t size = sizeof(s_qwen.key);
    err = nvs_get_str(handle, "api_key", s_qwen.key, &size);
    if (err == ESP_ERR_NVS_NOT_FOUND) {
        size = sizeof(s_qwen.key);
        err = nvs_get_str(handle, "apikey", s_qwen.key, &size);
    }
    nvs_close(handle);
    if (err != ESP_OK || !s_qwen.key[0]) {
        ESP_LOGW(TAG, "shared api_key unavailable: 0x%x", err);
        return ESP_ERR_NOT_FOUND;
    }
    s_qwen.controller = controller;
    extern const uint8_t _binary_qwen_root_pem_start[];
    mbedtls_x509_crt_init(&s_trust_root);
    if (mbedtls_x509_crt_parse(&s_trust_root, _binary_qwen_root_pem_start,
                              strlen((const char *)_binary_qwen_root_pem_start) + 1) != 0)
        return ESP_FAIL;
    s_qwen.jobs = xQueueCreate(1, sizeof(audio_job_t));
    s_qwen.events = xQueueCreate(64, sizeof(server_event_t));
    if (!s_qwen.jobs || !s_qwen.events) {
        if (s_qwen.jobs) vQueueDelete(s_qwen.jobs);
        if (s_qwen.events) vQueueDelete(s_qwen.events);
        s_qwen.jobs = NULL;
        s_qwen.events = NULL;
        memset(s_qwen.key, 0, sizeof(s_qwen.key));
        return ESP_ERR_NO_MEM;
    }
    if (xTaskCreatePinnedToCore(worker, "leef_qwen", 10240, &s_qwen, 4, NULL, 0)
        != pdPASS) {
        vQueueDelete(s_qwen.jobs);
        vQueueDelete(s_qwen.events);
        s_qwen.jobs = NULL;
        s_qwen.events = NULL;
        memset(s_qwen.key, 0, sizeof(s_qwen.key));
        return ESP_ERR_NO_MEM;
    }
    ESP_LOGI(TAG, "direct Qwen voice service ready");
    return ESP_OK;
}

bool app_qwen_ready(void) { return s_qwen.jobs != NULL; }

esp_err_t app_qwen_store_key(const uint8_t *data, size_t bytes)
{
    if (!data) return ESP_ERR_INVALID_ARG;
    if (bytes >= 3 && data[0] == 0xef && data[1] == 0xbb && data[2] == 0xbf) {
        data += 3;
        bytes -= 3;
    }
    while (bytes && (data[bytes - 1] == '\r' || data[bytes - 1] == '\n' || data[bytes - 1] == ' ')) --bytes;
    if (bytes < 20 || bytes > 256 || memcmp(data, "sk-", 3) != 0) return ESP_ERR_INVALID_ARG;
    for (size_t i = 0; i < bytes; ++i)
        if (data[i] <= 32 || data[i] > 126) return ESP_ERR_INVALID_ARG;
    char *key = malloc(bytes + 1);
    if (!key) return ESP_ERR_NO_MEM;
    memcpy(key, data, bytes);
    key[bytes] = 0;
    nvs_handle_t handle;
    esp_err_t err = nvs_open_from_partition("sysmeta", "shared", NVS_READWRITE, &handle);
    if (err == ESP_OK) {
        err = nvs_set_str(handle, "api_key", key);
        if (err == ESP_OK) err = nvs_commit(handle);
        nvs_close(handle);
    }
    memset(key, 0, bytes + 1);
    free(key);
    return err;
}

esp_err_t app_qwen_test_question(void)
{
    extern const uint8_t _binary_question_pcm_start[];
    extern const uint8_t _binary_question_pcm_end[];
    size_t bytes = _binary_question_pcm_end - _binary_question_pcm_start;
    uint8_t *copy = heap_caps_malloc(bytes, MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT);
    if (!copy) return ESP_ERR_NO_MEM;
    memcpy(copy, _binary_question_pcm_start, bytes);
    esp_err_t err = app_qwen_submit_audio(copy, bytes);
    if (err != ESP_OK) free(copy);
    return err;
}

esp_err_t app_qwen_submit_audio(uint8_t *pcm, size_t bytes)
{
    if (!s_qwen.jobs) return ESP_ERR_INVALID_STATE;
    if (!pcm || bytes < 3200 || bytes > MAX_AUDIO_BYTES) return ESP_ERR_INVALID_ARG;
    audio_job_t job = {.pcm = pcm, .bytes = bytes};
    return xQueueSend(s_qwen.jobs, &job, 0) == pdTRUE ? ESP_OK : ESP_ERR_TIMEOUT;
}
