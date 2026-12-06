// SPDX-License-Identifier: Apache-2.0
#include "app_clock.h"

#include <stdlib.h>
#include <stdio.h>
#include <string.h>
#include <time.h>
#include <sys/time.h>

#include "esp_event.h"
#include "esp_log.h"
#include "esp_netif.h"
#include "esp_netif_sntp.h"
#include "esp_wifi.h"
#include "nvs.h"
#include "nvs_flash.h"

static const char *TAG = "leef_clock";
static bool s_ntp_started;

esp_err_t app_clock_store_wifi(const uint8_t *data, size_t bytes)
{
    if (!data || bytes < 10 || bytes > 98) return ESP_ERR_INVALID_ARG;
    if (bytes >= 3 && data[0] == 0xef && data[1] == 0xbb && data[2] == 0xbf) {
        data += 3;
        bytes -= 3;
    }
    while (bytes && (data[bytes - 1] == '\r' || data[bytes - 1] == '\n' ||
                     data[bytes - 1] == ' ')) --bytes;
    const uint8_t *newline = memchr(data, '\n', bytes);
    if (!newline) return ESP_ERR_INVALID_ARG;
    size_t ssid_bytes = (size_t)(newline - data);
    if (ssid_bytes && data[ssid_bytes - 1] == '\r') --ssid_bytes;
    const uint8_t *password = newline + 1;
    size_t password_bytes = bytes - (size_t)(password - data);
    if (password_bytes && password[password_bytes - 1] == '\r') --password_bytes;
    if (!ssid_bytes || ssid_bytes > 32 || password_bytes < 8 || password_bytes > 63)
        return ESP_ERR_INVALID_ARG;
    for (size_t i = 0; i < ssid_bytes; ++i)
        if (data[i] < 32 || data[i] > 126) return ESP_ERR_INVALID_ARG;
    for (size_t i = 0; i < password_bytes; ++i)
        if (password[i] < 32 || password[i] > 126) return ESP_ERR_INVALID_ARG;

    char ssid[33] = {0};
    char secret[65] = {0};
    memcpy(ssid, data, ssid_bytes);
    memcpy(secret, password, password_bytes);
    nvs_handle_t handle;
    esp_err_t err = nvs_open_from_partition("sysmeta", "shared", NVS_READWRITE, &handle);
    if (err == ESP_OK) {
        err = nvs_set_str(handle, "wifi_ssid", ssid);
        if (err == ESP_OK) err = nvs_set_str(handle, "wifi_password", secret);
        if (err == ESP_OK) err = nvs_commit(handle);
        nvs_close(handle);
    }
    memset(secret, 0, sizeof(secret));
    return err;
}

static void bootstrap_clock_from_build(void)
{
    if (time(NULL) >= 1704067200) return;
    static const char *months[] = {"Jan", "Feb", "Mar", "Apr", "May", "Jun",
                                   "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"};
    char month[4] = {0};
    int day, year, hour, minute, second;
    if (sscanf(__DATE__, "%3s %d %d", month, &day, &year) != 3 ||
        sscanf(__TIME__, "%d:%d:%d", &hour, &minute, &second) != 3) return;
    int index = 0;
    while (index < 12 && strcmp(month, months[index]) != 0) ++index;
    if (index == 12) return;
    struct tm built = {.tm_year = year - 1900, .tm_mon = index, .tm_mday = day,
                       .tm_hour = hour, .tm_min = minute, .tm_sec = second, .tm_isdst = -1};
    time_t epoch = mktime(&built);
    if (epoch < 1704067200) return;
    struct timeval value = {.tv_sec = epoch};
    if (settimeofday(&value, NULL) == 0)
        ESP_LOGW(TAG, "time bootstrapped from firmware build; awaiting network sync");
}

static void time_synced(struct timeval *value)
{
    ESP_LOGI(TAG, "network time synchronized: %lld", (long long)value->tv_sec);
}

static void network_event(void *arg, esp_event_base_t base, int32_t id, void *data)
{
    (void)arg;
    if (base == WIFI_EVENT && id == WIFI_EVENT_STA_DISCONNECTED) {
        wifi_event_sta_disconnected_t *event = data;
        ESP_LOGW(TAG, "Wi-Fi disconnected reason=%u; reconnecting",
                 event ? (unsigned)event->reason : 0u);
        (void)esp_wifi_connect();
    } else if (base == IP_EVENT && id == IP_EVENT_STA_GOT_IP && !s_ntp_started) {
        esp_netif_sntp_start();
        s_ntp_started = true;
        ESP_LOGI(TAG, "network time synchronization started");
    }
}

esp_err_t app_clock_start(void)
{
    setenv("TZ", "CST-8", 1);
    tzset();
    bootstrap_clock_from_build();

    esp_err_t err = nvs_flash_init_partition("sysmeta");
    if (err != ESP_OK) return err;
    nvs_handle_t handle;
    err = nvs_open_from_partition("sysmeta", "shared", NVS_READONLY, &handle);
    if (err != ESP_OK) return err;
    char ssid[33] = {0};
    char password[65] = {0};
    size_t ssid_size = sizeof(ssid);
    size_t password_size = sizeof(password);
    err = nvs_get_str(handle, "wifi_ssid", ssid, &ssid_size);
    if (err == ESP_OK)
        err = nvs_get_str(handle, "wifi_password", password, &password_size);
    nvs_close(handle);
    if (err != ESP_OK || !ssid[0]) {
        memset(password, 0, sizeof(password));
        ESP_LOGW(TAG, "shared Wi-Fi is not configured; clock awaits setup");
        return ESP_ERR_NOT_FOUND;
    }

    err = esp_netif_init();
    if (err != ESP_OK) goto done;
    err = esp_event_loop_create_default();
    if (err != ESP_OK && err != ESP_ERR_INVALID_STATE) goto done;
    if (!esp_netif_create_default_wifi_sta()) {
        err = ESP_ERR_NO_MEM;
        goto done;
    }
    wifi_init_config_t init = WIFI_INIT_CONFIG_DEFAULT();
    err = esp_wifi_init(&init);
    if (err != ESP_OK) goto done;
    err = esp_event_handler_register(WIFI_EVENT, WIFI_EVENT_STA_DISCONNECTED,
                                     network_event, NULL);
    if (err != ESP_OK) goto done;
    err = esp_event_handler_register(IP_EVENT, IP_EVENT_STA_GOT_IP,
                                     network_event, NULL);
    if (err != ESP_OK) goto done;
    esp_sntp_config_t clock_config = ESP_NETIF_SNTP_DEFAULT_CONFIG("ntp.aliyun.com");
    clock_config.start = false;
    clock_config.sync_cb = time_synced;
    err = esp_netif_sntp_init(&clock_config);
    if (err != ESP_OK) goto done;
    wifi_config_t config = {0};
    memcpy(config.sta.ssid, ssid, strlen(ssid));
    memcpy(config.sta.password, password, strlen(password));
    err = esp_wifi_set_mode(WIFI_MODE_STA);
    if (err == ESP_OK) err = esp_wifi_set_config(WIFI_IF_STA, &config);
    memset(config.sta.password, 0, sizeof(config.sta.password));
    if (err == ESP_OK) err = esp_wifi_start();
    if (err == ESP_OK) err = esp_wifi_connect();
    if (err == ESP_OK) ESP_LOGI(TAG, "connecting to configured Wi-Fi for time");
done:
    memset(password, 0, sizeof(password));
    return err;
}
