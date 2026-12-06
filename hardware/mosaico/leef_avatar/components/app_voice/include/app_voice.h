// SPDX-License-Identifier: Apache-2.0
#pragma once

#include "app_hello.h"
#include "esp_err.h"

/* Start the onboard microphone and the bundled Hi,乐鑫 wake model.
 * The controller remains owned by the caller and must live until reboot. */
esp_err_t app_voice_start(app_hello_handle_t controller);
