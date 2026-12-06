#pragma once

#include <stddef.h>
#include <stdint.h>

#include "app_hello.h"
#include "esp_err.h"

esp_err_t moss_usb_start(app_hello_handle_t controller);
esp_err_t moss_usb_ready(void);
esp_err_t moss_usb_publish(const uint8_t *pcm, size_t bytes);
