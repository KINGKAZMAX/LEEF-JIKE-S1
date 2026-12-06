#pragma once
#include "app_hello.h"
#include "esp_err.h"
/* One singleton task owns IMU and UDP; controller must outlive the task. */
esp_err_t app_vacuum_start(app_hello_handle_t controller);
