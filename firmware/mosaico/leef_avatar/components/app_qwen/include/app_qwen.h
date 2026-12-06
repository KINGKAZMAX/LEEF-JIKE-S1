// SPDX-License-Identifier: Apache-2.0
#pragma once

#include <stddef.h>
#include <stdint.h>
#include "app_hello.h"
#include "esp_err.h"

/* Load the board's private api_key and start its direct Qwen connection worker. */
esp_err_t app_qwen_start(app_hello_handle_t controller);

/* Takes ownership of PSRAM PCM16 mono 16 kHz data only on ESP_OK. */
esp_err_t app_qwen_submit_audio(uint8_t *pcm, size_t bytes);

bool app_qwen_ready(void);
/* Submit the bundled test question without requiring microphone input. */
esp_err_t app_qwen_test_question(void);
/* Persist a private API key; restart to load it. Never echoes the value. */
esp_err_t app_qwen_store_key(const uint8_t *data, size_t bytes);
