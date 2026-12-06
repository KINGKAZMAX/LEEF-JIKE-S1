// SPDX-License-Identifier: Apache-2.0
#pragma once

#include "esp_err.h"

#include <stddef.h>
#include <stdint.h>

/* Connect using Vibe Mode's shared Wi-Fi credentials and synchronize time. */
esp_err_t app_clock_start(void);

/* Persist a private two-line payload: SSID on line one, password on line two. */
esp_err_t app_clock_store_wifi(const uint8_t *data, size_t bytes);
