// SPDX-License-Identifier: Apache-2.0
#include "app_display.h"
#include "app_clock.h"
#include "app_hello.h"
#include "app_sound.h"
#include "app_voice.h"
#include "app_qwen.h"
#include "app_vacuum.h"
#include "bundle_gsp.h"
#include "ui_bundle.h"
#include "esp_iris.h"
#include "esp_log.h"
#include "iris_ota_support.h"
#include "iris_screen_mirror.h"
#include "nvs_flash.h"
#include "esp_ota_ops.h"

#include <string.h>

static const char *TAG = "leef_avatar";
#define LEEF_RPC_SERVICE_ID 0x4c45
#define LEEF_RPC_WAKE_METHOD 1
#define LEEF_RPC_SAVED_METHOD 2
#define LEEF_RPC_FOUND_METHOD 3
#define LEEF_RPC_DESKTOP_METHOD 10

/* The composition root retains owned handles, never controller internals. */
static struct {
    esp_gsp_handle_t ui;
    app_hello_handle_t controller;
} application;

/* Version, scene, page, rules, little-endian session and acknowledged key,
 * followed by the completion counts.
 * Reply: version, last applied view, last key sequence, then queued key codes. */
static esp_err_t leef_desktop_rpc(const esp_iris_rpc_request_t *request,
                                  uint8_t *response, size_t capacity,
                                  size_t *response_size, void *user_ctx)
{
    if (request->payload_size != 15 || capacity < 8 + LEEF_DESKTOP_KEY_QUEUE)
        return ESP_ERR_INVALID_ARG;
    const uint8_t *data = request->payload;
    if (data[0] != 1 || data[1] > LEEF_VIEW_FILE || data[2] > 48 || data[3] > 7)
        return ESP_ERR_INVALID_ARG;
    uint32_t session = 0;
    uint32_t acknowledged = 0;
    for (size_t i = 0; i < 4; ++i) {
        session |= (uint32_t)data[4 + i] << (i * 8);
        acknowledged |= (uint32_t)data[8 + i] << (i * 8);
    }
    if (!session) return ESP_ERR_INVALID_ARG;
    leef_view_t desired = {data[1], data[2], data[3], data[12], data[13], data[14]}, shown;
    uint32_t last_key;
    size_t count = app_hello_sync_desktop(user_ctx, desired, session, acknowledged,
                                        &shown, &last_key, response + 8);
    response[0] = 1;
    response[1] = shown.scene;
    response[2] = shown.page;
    response[3] = shown.rules;
    for (size_t i = 0; i < 4; ++i)
        response[4 + i] = (uint8_t)(last_key >> (i * 8));
    *response_size = 8 + count;
    return ESP_OK;
}

static esp_err_t leef_event_rpc(const esp_iris_rpc_request_t *request,
                                uint8_t *response, size_t response_capacity,
                                size_t *response_size, void *user_ctx)
{
    (void)response;
    (void)response_capacity;
    app_hello_handle_t controller = user_ctx;
    if (!request || !response_size) return ESP_ERR_INVALID_ARG;
    if (request->method_id == 5) {
        *response_size = 0;
        if (request->payload_size >= 3 &&
            memcmp(request->payload, "sk-", 3) != 0)
            return app_clock_store_wifi(request->payload, request->payload_size);
        return app_qwen_store_key(request->payload, request->payload_size);
    }
    if (request->payload_size != 0) return ESP_ERR_INVALID_ARG;
    if (request->method_id == 4) {
        *response_size = 0;
        return app_qwen_test_question();
    }
    leef_event_t event;
    switch (request->method_id) {
    case 8: event = LEEF_EVENT_LEFT_HOLD; break;
    case 9: event = LEEF_EVENT_RIGHT_HOLD; break;
    case 6: event = LEEF_EVENT_FILES; break;
    case 7: event = LEEF_EVENT_ACTION; break;
    case LEEF_RPC_WAKE_METHOD: event = LEEF_EVENT_WAKE; break;
    case LEEF_RPC_SAVED_METHOD: event = LEEF_EVENT_SAVED; break;
    case LEEF_RPC_FOUND_METHOD: event = LEEF_EVENT_FOUND; break;
    default: return ESP_ERR_NOT_SUPPORTED;
    }
    if (request->method_id >= 6 && request->method_id <= 9 &&
        app_hello_desktop_key(controller, event)) {
        *response_size = 0;
        return ESP_OK;
    }
    if (app_hello_post_event(controller, event) != ESP_GSP_OK) return ESP_ERR_INVALID_STATE;
    if (event == LEEF_EVENT_SAVED) (void)app_sound_post(LEEF_SOUND_SAVED);
    if (event == LEEF_EVENT_FOUND) (void)app_sound_post(LEEF_SOUND_FOUND);
    *response_size = 0;
    return ESP_OK;
}

void app_main(void)
{
    ESP_ERROR_CHECK_WITHOUT_ABORT(esp_iris_boot_probe());
    ESP_ERROR_CHECK(nvs_flash_init());
    /* A retained-loader launch can reach ota_0 with both OTA selection records
     * absent. Initialize only that missing-record case through the validating
     * SDK API; never accept an INVALID/ABORTED image or bypass mark_healthy. */
    const esp_partition_t *running = esp_ota_get_running_partition();
    esp_ota_img_states_t ota_state;
    if (running && running->subtype >= ESP_PARTITION_SUBTYPE_APP_OTA_MIN &&
        running->subtype < ESP_PARTITION_SUBTYPE_APP_OTA_MAX &&
        esp_ota_get_state_partition(running, &ota_state) == ESP_ERR_NOT_FOUND) {
        ESP_ERROR_CHECK(esp_ota_set_boot_partition(running));
        ESP_LOGI(TAG, "Initialized missing OTA selection for running application");
    }
    /* Recovery must remain reachable even when the UI bundle cannot be loaded. */
    iris_ota_support_start();

    esp_gsp_config_t config;
    ESP_ERROR_CHECK(ui_bundle_open(&config));
    esp_gsp_esp_lcd_config_t display;
    const esp_err_t display_err = app_display_init(&display);
    if (display_err != ESP_OK) {
        ESP_LOGE(TAG, "Display unavailable (0x%x); Recovery RPC remains active", display_err);
        return;
    }
    ESP_ERROR_CHECK(iris_screen_mirror_init());
    ESP_ERROR_CHECK(esp_gsp_esp_lcd_start(&config, &display, &application.ui));
    ESP_ERROR_CHECK(iris_screen_mirror_attach(application.ui));
    ESP_ERROR_CHECK(app_hello_create(application.ui, &application.controller));
    ESP_ERROR_CHECK(esp_iris_rpc_register(LEEF_RPC_SERVICE_ID, LEEF_RPC_WAKE_METHOD,
                                          leef_event_rpc, application.controller));
    ESP_ERROR_CHECK(esp_iris_rpc_register(LEEF_RPC_SERVICE_ID, LEEF_RPC_SAVED_METHOD,
                                          leef_event_rpc, application.controller));
    ESP_ERROR_CHECK(esp_iris_rpc_register(LEEF_RPC_SERVICE_ID, LEEF_RPC_FOUND_METHOD,
                                          leef_event_rpc, application.controller));
    ESP_ERROR_CHECK(esp_iris_rpc_register(LEEF_RPC_SERVICE_ID, 6, leef_event_rpc, application.controller));
    ESP_ERROR_CHECK(esp_iris_rpc_register(LEEF_RPC_SERVICE_ID, 7, leef_event_rpc, application.controller));
    ESP_ERROR_CHECK(esp_iris_rpc_register(LEEF_RPC_SERVICE_ID, 8, leef_event_rpc, application.controller));
    ESP_ERROR_CHECK(esp_iris_rpc_register(LEEF_RPC_SERVICE_ID, 9, leef_event_rpc, application.controller));
    ESP_ERROR_CHECK(esp_iris_rpc_register(LEEF_RPC_SERVICE_ID, LEEF_RPC_DESKTOP_METHOD,
                                          leef_desktop_rpc, application.controller));
    const esp_err_t sound_err = app_sound_start();
    ESP_ERROR_CHECK(esp_iris_rpc_register(LEEF_RPC_SERVICE_ID, 4,
                                          leef_event_rpc, application.controller));
    ESP_ERROR_CHECK(esp_iris_rpc_register(LEEF_RPC_SERVICE_ID, 5,
                                          leef_event_rpc, application.controller));
    if (sound_err != ESP_OK) ESP_LOGE(TAG, "Board speaker unavailable: 0x%x", sound_err);
    const esp_err_t clock_err = app_clock_start();
    if (clock_err != ESP_OK) ESP_LOGW(TAG, "Network clock unavailable: 0x%x", clock_err);
    const esp_err_t qwen_err = app_qwen_start(application.controller);
    if (qwen_err != ESP_OK) ESP_LOGW(TAG, "Qwen unavailable: 0x%x", qwen_err);
    const esp_err_t voice_err = app_voice_start(application.controller);
    if (voice_err != ESP_OK) ESP_LOGE(TAG, "Board microphone unavailable: 0x%x", voice_err);
    const esp_err_t motion_err = app_vacuum_start(application.controller);
    if (motion_err != ESP_OK) ESP_LOGW(TAG, "Motion controller unavailable: 0x%x", motion_err);
    /* GSP retains the callback context. Device UI/controller live until reboot;
     * teardown requires quiescing GSP before app_hello_destroy(), then closing UI. */
    ESP_LOGI(TAG, "GSP Hello World ready");
}
