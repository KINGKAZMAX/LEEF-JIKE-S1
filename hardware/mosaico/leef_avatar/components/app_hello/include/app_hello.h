// SPDX-License-Identifier: Apache-2.0
#pragma once

#include "esp_gsp.h"

#ifdef __cplusplus
extern "C" {
#endif

typedef struct app_hello *app_hello_handle_t;

typedef enum {
    LEEF_EVENT_SLEEP,
    LEEF_EVENT_WAKE,
    LEEF_EVENT_SAVED,
    LEEF_EVENT_FOUND,
    LEEF_EVENT_FILES,
    LEEF_EVENT_ACTION,
    LEEF_EVENT_LEFT_HOLD,
    LEEF_EVENT_RIGHT_HOLD,
} leef_event_t;

/** Create the LEEF controller on the GSP UI thread. The caller owns the handle. */
esp_gsp_err_t app_hello_create(esp_gsp_handle_t ui, app_hello_handle_t *out_handle);

/** Apply a verified app event on the UI thread; no file operation is performed. */
esp_gsp_err_t app_hello_trigger(app_hello_handle_t handle, leef_event_t event);

/** Queue one event from another task; the UI timer applies it on the render task. */
esp_gsp_err_t app_hello_post_event(app_hello_handle_t handle, leef_event_t event);
/* Copy a short UTF-8 reply for the bottom caption; safe from other tasks. */
esp_gsp_err_t app_hello_post_reply(app_hello_handle_t handle, const char *text);

bool app_hello_is_file_open(app_hello_handle_t handle);

typedef enum {
    LEEF_VIEW_IDLE,
    LEEF_VIEW_DOWNLOADS,
    LEEF_VIEW_DESKTOP,
    LEEF_VIEW_FILE,
} leef_view_scene_t;

typedef struct {
    uint8_t scene;
    uint8_t page;
    uint8_t rules;
    uint8_t count;
    uint8_t groups;
    uint8_t renamed;
} leef_view_t;

#ifdef ESP_PLATFORM
#define LEEF_DESKTOP_KEY_QUEUE 8

/* Exchange the desktop's view and acknowledged physical key events. */
size_t app_hello_sync_desktop(app_hello_handle_t handle, leef_view_t desired,
                              uint32_t session, uint32_t acknowledged,
                              leef_view_t *shown, uint32_t *last_key, uint8_t *keys);
bool app_hello_desktop_key(app_hello_handle_t handle, leef_event_t key);
#endif

/** Detach callbacks and free the controller after UI dispatch has stopped. */
esp_gsp_err_t app_hello_destroy(app_hello_handle_t *handle);

#ifdef __cplusplus
}
#endif
