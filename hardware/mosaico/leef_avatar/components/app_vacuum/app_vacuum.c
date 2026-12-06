// SPDX-License-Identifier: Apache-2.0
#include "app_vacuum.h"
#include "bsp/esp_mosaico.h"
#include "bsp/imu.h"
#include "mosaico_module_interact.h"
#include "driver/gpio.h"
#include "esp_netif.h"
#include "esp_log.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "lwip/sockets.h"
#include <stdio.h>
#include <string.h>
#include <errno.h>

static const char *TAG = "leef_vacuum";
static bool started;

static void motion_task(void *arg)
{
    app_hello_handle_t controller = arg;
    int fd = socket(AF_INET, SOCK_DGRAM, IPPROTO_UDP);
    if (fd < 0) { ESP_LOGE(TAG, "UDP unavailable"); vTaskDelete(NULL); return; }
    struct timeval timeout = {.tv_usec = 1000};
    setsockopt(fd, SOL_SOCKET, SO_RCVTIMEO, &timeout, sizeof(timeout));
    bool was_held = false;
    unsigned sequence = 0;
    unsigned left_count = 0, right_count = 0;
    unsigned left_samples = 0, right_samples = 0;
    bool left_down = false, right_down = false;
    mosaico_interact_handle_t keys = NULL;
    mosaico_interact_config_t key_config = MOSAICO_INTERACT_DEFAULT_CONFIG();
    key_config.button_mode = MOSAICO_INTERACT_BUTTON_MODE_GPIO;
    TickType_t next_discovery = 0, left_at = 0, right_at = 0;
    char packet[128];
    char token[33] = "";
    struct sockaddr_in destination = {.sin_family = AF_INET, .sin_port = htons(47823)};
    for (;;) {
        TickType_t now = xTaskGetTickCount();
        if (!keys && (int32_t)(now - next_discovery) >= 0) {
            esp_err_t key_err = mosaico_interact_open(&key_config, &keys);
            next_discovery = xTaskGetTickCount() + pdMS_TO_TICKS(3000);
            if (key_err == ESP_OK) ESP_LOGI(TAG, "LEEF mechanical keys connected");
        }
        if (keys) {
            mosaico_interact_inputs_t input;
            if (mosaico_interact_read_inputs(keys, &input) == ESP_OK) {
                left_samples = input.left_pressed ? (left_samples < 3 ? left_samples + 1 : 3) : 0;
                right_samples = input.right_pressed ? (right_samples < 3 ? right_samples + 1 : 3) : 0;
                if (left_samples == 3 && !left_down) {left_down=true;left_at=now;}
                if (right_samples == 3 && !right_down) {right_down=true;right_at=now;}
                if (!input.left_pressed && left_down) {
                    bool held=(now-left_at)>=pdMS_TO_TICKS(550);
                    leef_event_t event = held ? LEEF_EVENT_LEFT_HOLD : LEEF_EVENT_ACTION;
                    if (!app_hello_desktop_key(controller, event)) {
                        if (!app_hello_is_file_open(controller)) ++left_count;
                        (void)app_hello_post_event(controller, event);
                    }
                    left_down=false;
                }
                if (!input.right_pressed && right_down) {
                    bool held=(now-right_at)>=pdMS_TO_TICKS(550);
                    leef_event_t event = held ? LEEF_EVENT_RIGHT_HOLD : LEEF_EVENT_FILES;
                    if (!app_hello_desktop_key(controller, event)) {
                        if (!app_hello_is_file_open(controller)) ++right_count;
                        (void)app_hello_post_event(controller, event);
                    }
                    right_down=false;
                }
            } else {
                (void)mosaico_interact_close(keys);
                keys = NULL;
                left_down = right_down = false;
                left_samples = right_samples = 0;
            }
        }
        esp_netif_t *netif = esp_netif_get_handle_from_ifkey("WIFI_STA_DEF");
        esp_netif_ip_info_t ip = {0};
        if (netif && esp_netif_get_ip_info(netif, &ip) == ESP_OK && ip.ip.addr) {
            /* Hotspot host is the station gateway; no broadcast of sensor data. */
            if (destination.sin_addr.s_addr != ip.gw.addr) token[0] = 0;
            destination.sin_addr.s_addr = ip.gw.addr;
            struct sockaddr_in sender;
            socklen_t sender_len = sizeof(sender);
            int got = recvfrom(fd, packet, sizeof(packet) - 1, 0,
                               (struct sockaddr *)&sender, &sender_len);
            if (got == 37 && sender.sin_addr.s_addr == ip.gw.addr &&
                memcmp(packet, "PAIR ", 5) == 0) {
                bool valid = true;
                for (int i = 5; i < 37; ++i)
                    if (!((packet[i] >= '0' && packet[i] <= '9') ||
                          (packet[i] >= 'a' && packet[i] <= 'f'))) valid = false;
                if (valid) { memcpy(token, packet + 5, 32); token[32] = 0; }
            }
            float gx = 0, gy = 0, gz = 0;
            bool held = gpio_get_level(BSP_BUTTON_AI_GPIO) == BSP_BUTTON_ACTIVE_LEVEL;
            if (bsp_imu_get_gyro(&gx, &gy, &gz) != ESP_OK) held = false;
            if (held && !was_held) (void)app_hello_post_event(controller, LEEF_EVENT_WAKE);
            if (!held && was_held) (void)app_hello_post_event(controller, LEEF_EVENT_SLEEP);
            was_held = held;
            int length = snprintf(packet, sizeof(packet),
                "LEEF1 %s %u %d %.2f %.2f", token[0] ? token : "hello",
                sequence++, held, -gz, gx);
            if (length > 0 && length < sizeof(packet))
                (void)sendto(fd, packet, length, 0,
                             (struct sockaddr *)&destination, sizeof(destination));
        }
        if (token[0] && destination.sin_addr.s_addr) {
            int length = snprintf(packet, sizeof(packet), "LEEFKEY %s %u %u %u",
                                  token, sequence, left_count, right_count);
            if (length > 0 && length < sizeof(packet))
                (void)sendto(fd, packet, length, 0,
                             (struct sockaddr *)&destination, sizeof(destination));
        }
        vTaskDelay(pdMS_TO_TICKS(20));
    }
}

esp_err_t app_vacuum_start(app_hello_handle_t controller)
{
    if (!controller || started) return ESP_ERR_INVALID_STATE;
    esp_err_t err = bsp_imu_init();
    if (err != ESP_OK) return err;
    err = bsp_imu_start(NULL);
    if (err != ESP_OK) { bsp_imu_deinit(); return err; }
    gpio_config_t button = {.pin_bit_mask = 1ULL << BSP_BUTTON_AI_GPIO,
                           .mode = GPIO_MODE_INPUT, .pull_up_en = GPIO_PULLUP_ENABLE};
    err = gpio_config(&button);
    if (err != ESP_OK) { bsp_imu_deinit(); return err; }
    if (xTaskCreate(motion_task, "leef_motion", 6144, controller, 3, NULL) != pdPASS) {
        bsp_imu_deinit(); return ESP_ERR_NO_MEM;
    }
    started = true;
    ESP_LOGI(TAG, "AI hold + gyroscope streaming to Wi-Fi gateway:47823");
    return ESP_OK;
}
