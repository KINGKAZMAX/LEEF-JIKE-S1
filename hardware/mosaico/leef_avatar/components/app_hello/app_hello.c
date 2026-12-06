// SPDX-License-Identifier: Apache-2.0
#include "app_hello.h"
#include "file_ui.h"

#include <stdint.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
#ifdef ESP_PLATFORM
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#endif
#ifdef _WIN32
#include <stdio.h>
#include <windows.h>
#endif

#include "bundle_gsp.h"

enum leef_state { LEEF_IDLE, LEEF_SLEEP, LEEF_WAKE, LEEF_SAVED, LEEF_FOUND, LEEF_REPLY };
enum orb_frame { ORB_OPEN, ORB_SLEEP, ORB_LARGE };

struct app_hello {
    esp_gsp_handle_t ui;
    file_ui_t *files;
    void *timer;
    enum leef_state state;
    unsigned tick;
    unsigned idle_tick;
    unsigned idle_age;
    unsigned motion_tick;
    unsigned gaze_tick;
    unsigned render_phase;
    unsigned blink_next;
    unsigned rng;
    int orb_x_q4;
    int orb_y_q4;
    int orb_goal_x;
    int orb_goal_y;
    int gaze_x_q4;
    int gaze_y_q4;
    int gaze_goal_x;
    int gaze_goal_y;
    int shown_x;
    int shown_y;
    int shown_eye_x;
    int shown_eye_y;
    int shown_closed;
    int shown_sleep;
    int shown_state;
    int shown_orb;
    time_t shown_minute;
    esp_gsp_err_t last_error;
    volatile int pending_event;
    char *pending_reply;
    char *reply_text;
#ifdef ESP_PLATFORM
    portMUX_TYPE desktop_lock;
    TickType_t desktop_seen;
    uint32_t desktop_session;
    uint32_t key_sequence;
    uint8_t keys[LEEF_DESKTOP_KEY_QUEUE];
    unsigned key_head, key_count;
    leef_view_t desktop_pending, desktop_shown;
    bool desktop_in_control;
#endif
};

#ifdef ESP_PLATFORM
/* One short lease per workbench. Disconnecting restores the native controls. */
static bool desktop_active(const struct app_hello *app, TickType_t now)
{
    return app->desktop_session && now - app->desktop_seen < pdMS_TO_TICKS(2500);
}

size_t app_hello_sync_desktop(app_hello_handle_t app, leef_view_t desired,
                              uint32_t session, uint32_t acknowledged,
                              leef_view_t *shown, uint32_t *last_key, uint8_t *keys)
{
    const TickType_t now = xTaskGetTickCount();
    portENTER_CRITICAL(&app->desktop_lock);
    if (session != app->desktop_session) {
        app->desktop_session = session;
        app->key_head = 0;
        app->key_count = 0;
        app->key_sequence = 0;
    }
    app->desktop_seen = now;
    if (acknowledged > app->key_sequence) acknowledged = 0;
    while (app->key_count &&
           acknowledged >= app->key_sequence - app->key_count + 1) {
        app->key_head = (app->key_head + 1) % LEEF_DESKTOP_KEY_QUEUE;
        --app->key_count;
    }
    size_t count = app->key_count;
    for (size_t i = 0; i < count; ++i)
        keys[i] = app->keys[(app->key_head + i) % LEEF_DESKTOP_KEY_QUEUE];
    *last_key = app->key_sequence;
    app->desktop_pending = desired;
    *shown = app->desktop_shown;
    portEXIT_CRITICAL(&app->desktop_lock);
    return count;
}

bool app_hello_desktop_key(app_hello_handle_t app, leef_event_t key)
{
    const TickType_t now = xTaskGetTickCount();
    portENTER_CRITICAL(&app->desktop_lock);
    bool active = desktop_active(app, now);
    if (active && app->key_count < LEEF_DESKTOP_KEY_QUEUE) {
        unsigned index = (app->key_head + app->key_count) % LEEF_DESKTOP_KEY_QUEUE;
        app->keys[index] = (uint8_t)key;
        ++app->key_count;
        ++app->key_sequence;
    }
    portEXIT_CRITICAL(&app->desktop_lock);
    return active;
}

static void apply_desktop_view(struct app_hello *app)
{
    const TickType_t now = xTaskGetTickCount();
    portENTER_CRITICAL(&app->desktop_lock);
    bool active = desktop_active(app, now);
    if (!active) {
        app->key_count = 0;
        app->desktop_shown.scene = UINT8_MAX;
    }
    leef_view_t desired = app->desktop_pending;
    leef_view_t shown = app->desktop_shown;
    portEXIT_CRITICAL(&app->desktop_lock);
    if (!active) {
        if (app->desktop_in_control) {
            file_ui_release_desktop(app->files);
            app->desktop_in_control = false;
        }
        return;
    }
    if (memcmp(&desired, &shown, sizeof(desired)) == 0) return;
    app->desktop_in_control = true;
    if (file_ui_show_desktop_view(app->files, desired)) {
        portENTER_CRITICAL(&app->desktop_lock);
        app->desktop_shown = desired;
        portEXIT_CRITICAL(&app->desktop_lock);
    }
}
#endif

static int swap_pending(struct app_hello *app, int value)
{
#ifdef _WIN32
    return (int)InterlockedExchange((volatile LONG *)&app->pending_event, (LONG)value);
#else
    return __atomic_exchange_n(&app->pending_event, value, __ATOMIC_ACQ_REL);
#endif
}

static char *swap_reply(struct app_hello *app, char *value)
{
#ifdef _WIN32
    return InterlockedExchangePointer((void *volatile *)&app->pending_reply, value);
#else
    return __atomic_exchange_n(&app->pending_reply, value, __ATOMIC_ACQ_REL);
#endif
}

#define FRAME_MS 50
#define TRANSIENT_TICKS 80
#define WAKE_TICKS 160
#define SLEEP_AFTER_TICKS 600

static unsigned next_random(struct app_hello *app)
{
    app->rng = app->rng * 1664525u + 1013904223u;
    return app->rng;
}

static int approach(int current, int target, int divisor)
{
    int delta = target - current;
    if (delta == 0) return current;
    if (delta > 0 && delta < divisor) return current + 1;
    if (delta < 0 && delta > -divisor) return current - 1;
    return current + delta / divisor;
}

static void record_at(struct app_hello *app, esp_gsp_err_t result, int line)
{
    if (result != ESP_GSP_OK) {
        app->last_error = result;
#ifdef _WIN32
        fprintf(stderr, "LEEF GSP error %d at line %d\n", result, line);
#else
        (void)line;
#endif
    }
}

#define record(app, result) record_at((app), (result), __LINE__)

static const gsp_component_key_t orb_keys[] = {
    GSP_LEEF_OBJ_KEY_ORB_OPEN, GSP_LEEF_OBJ_KEY_ORB_SLEEP, GSP_LEEF_OBJ_KEY_ORB_LARGE,
};

static const char *const status_texts[] = {
    "我在这里", "正在休息", "我醒啦", "资料已收进 LEEF", "找到相关图片", "",
};

static const gsp_component_key_t sleep_keys[] = {
    GSP_LEEF_OBJ_KEY_SLEEP_Z_1, GSP_LEEF_OBJ_KEY_SLEEP_Z_2,
    GSP_LEEF_OBJ_KEY_SLEEP_Z_3,
};

static void update_clock(struct app_hello *app)
{
    time_t now = time(NULL);
    if (now < 1704067200 || now / 60 == app->shown_minute) return;
    struct tm local;
#ifdef _WIN32
    if (localtime_s(&local, &now) != 0) return;
#else
    if (!localtime_r(&now, &local)) return;
#endif
    char clock_text[8];
    if (strftime(clock_text, sizeof(clock_text), "%H:%M", &local) == 0) return;
    record(app, esp_gsp_component_set_text(app->ui, GSP_LEEF_OBJ_KEY_TIME_TEXT,
                                           clock_text));
    app->shown_minute = now / 60;
}

static void draw(struct app_hello *app)
{
    enum orb_frame frame = ORB_OPEN;
    if (app->state == LEEF_SLEEP) {
        frame = ORB_SLEEP;
    } else if (app->state == LEEF_SAVED ||
               (app->state == LEEF_WAKE && (app->tick / 16) % 2 == 0) ||
               (app->state == LEEF_FOUND && (app->tick / 8) % 2 == 1)) {
        frame = ORB_LARGE;
    }
    if (app->shown_orb != (int)frame) {
        for (unsigned i = 0; i < 3; ++i)
            record(app, esp_gsp_component_set_visible(app->ui, orb_keys[i], i == (unsigned)frame));
        app->shown_orb = frame;
    }
    if (app->shown_state != (int)app->state) {
        const char *caption = app->state == LEEF_REPLY && app->reply_text ?
                              app->reply_text : status_texts[app->state];
        record(app, esp_gsp_component_set_text(app->ui, GSP_LEEF_OBJ_KEY_STATUS_TEXT,
                                               caption));
        app->shown_state = app->state;
    }
    int sleeping = app->state == LEEF_SLEEP;
    if (app->shown_sleep != sleeping) {
        for (unsigned i = 0; i < 3; ++i)
            record(app, esp_gsp_component_set_visible(app->ui, sleep_keys[i], sleeping));
        app->shown_sleep = sleeping;
    }
    if (sleeping) {
        for (unsigned i = 0; i < 3; ++i) {
            unsigned phase = (app->tick + i * 35u) % 105u;
            int z_x = 229 + (int)i * 20 + (int)(phase / 9u);
            int z_y = 86 - (int)(phase * 75u / 105u);
            record(app, esp_gsp_component_set_position(app->ui, sleep_keys[i], z_x, z_y));
        }
    }
    int closed = app->state == LEEF_SLEEP ||
                 (app->state == LEEF_WAKE && app->tick == 0) ||
                 (app->state == LEEF_IDLE && app->idle_tick >= app->blink_next &&
                  app->idle_tick < app->blink_next + 4);
    if (app->shown_closed != closed) {
        record(app, esp_gsp_component_set_visible(app->ui, GSP_LEEF_OBJ_KEY_EYE_LEFT, false));
        record(app, esp_gsp_component_set_visible(app->ui, GSP_LEEF_OBJ_KEY_EYE_RIGHT, false));
        record(app, esp_gsp_component_set_visible(app->ui, GSP_LEEF_OBJ_KEY_EYE_LEFT_CLOSED, false));
        record(app, esp_gsp_component_set_visible(app->ui, GSP_LEEF_OBJ_KEY_EYE_RIGHT_CLOSED, false));
        app->shown_closed = closed;
    }
    int x = app->orb_x_q4 / 4;
    int y = app->orb_y_q4 / 4;
    if (x != app->shown_x || y != app->shown_y) {
        record(app, esp_gsp_component_set_position(app->ui, GSP_LEEF_OBJ_KEY_ORB, x, y));
        app->shown_x = x;
        app->shown_y = y;
    }
    int eye_x = app->gaze_x_q4 / 4;
    int eye_y = app->gaze_y_q4 / 4;
    if (eye_x != app->shown_eye_x || eye_y != app->shown_eye_y) {
        record(app, esp_gsp_component_set_position(app->ui, GSP_LEEF_OBJ_KEY_EYE_LEFT,
                                                    103 + eye_x, 120 + eye_y));
        record(app, esp_gsp_component_set_position(app->ui, GSP_LEEF_OBJ_KEY_EYE_RIGHT,
                                                    174 + eye_x, 120 + eye_y));
        app->shown_eye_x = eye_x;
        app->shown_eye_y = eye_y;
    }
    update_clock(app);
}

static void frame_tick(esp_gsp_handle_t ui, void *ctx)
{
    (void)ui;
    struct app_hello *app = ctx;
#ifdef ESP_PLATFORM
    apply_desktop_view(app);
#endif
    int pending = swap_pending(app, 0);
    if (pending) app_hello_trigger(app, (leef_event_t)(pending - 1));
    char *reply = swap_reply(app, NULL);
    if (reply) {
        free(app->reply_text);
        app->reply_text = reply;
        app->state = LEEF_REPLY;
        app->shown_state = -1;
        app->tick = 0;
        app->idle_age = 0;
    }
    file_ui_tick(app->files);
    if(file_ui_active(app->files))return;
    if (app->state == LEEF_IDLE) {
        ++app->idle_tick;
        if (app->idle_tick > app->blink_next + 4)
            app->blink_next = app->idle_tick + 50 + next_random(app) % 50;
        if (++app->idle_age >= SLEEP_AFTER_TICKS) {
            app->state = LEEF_SLEEP;
            app->tick = 0;
        }
    } else if (app->state == LEEF_SLEEP) {
        ++app->tick;
    } else if (++app->tick >=
               (app->state == LEEF_WAKE ? WAKE_TICKS : TRANSIENT_TICKS)) {
        app->state = LEEF_IDLE;
        app->tick = 0;
        app->idle_tick = 0;
        app->idle_age = 0;
        app->blink_next = 50 + next_random(app) % 50;
    }
    if (app->state == LEEF_SLEEP) {
        app->orb_goal_x = 90;
        app->orb_goal_y = 69;
        app->gaze_goal_x = 0;
        app->gaze_goal_y = 0;
    } else {
        unsigned motion_interval = app->state == LEEF_WAKE ? 14 : 36 + (app->rng & 31u);
        if (++app->motion_tick >= motion_interval) {
            app->motion_tick = 0;
            app->orb_goal_x = 57 + (int)(next_random(app) % 68);
            app->orb_goal_y = 38 + (int)(next_random(app) % 67);
        }
        unsigned gaze_interval = app->state == LEEF_WAKE ? 10 :
                                 24 + ((app->rng >> 8) & 31u);
        if (++app->gaze_tick >= gaze_interval) {
            app->gaze_tick = 0;
            app->gaze_goal_x = (int)(next_random(app) % 31) - 15;
            app->gaze_goal_y = (int)(next_random(app) % 17) - 8;
        }
    }
    int speed = app->state == LEEF_WAKE ? 4 : 9;
    app->orb_x_q4 = approach(app->orb_x_q4, app->orb_goal_x * 4, speed);
    app->orb_y_q4 = approach(app->orb_y_q4, app->orb_goal_y * 4, speed);
    app->gaze_x_q4 = approach(app->gaze_x_q4, app->gaze_goal_x * 4, 5);
    app->gaze_y_q4 = approach(app->gaze_y_q4, app->gaze_goal_y * 4, 5);
    /* The OLED presenter cannot reliably accept a full moving-orb commit every
     * 50 ms while TLS/audio buffers are active. Keep motion physics at 20 Hz,
     * but submit visual changes at 10 Hz so the render queue never backs up. */
    if ((++app->render_phase & 1u) == 0) draw(app);
}

esp_gsp_err_t app_hello_post_event(app_hello_handle_t handle, leef_event_t event)
{
    if (!handle || event < LEEF_EVENT_SLEEP || event > LEEF_EVENT_RIGHT_HOLD)
        return ESP_GSP_ERR_INVALID_ARG;
    swap_pending(handle, (int)event + 1);
    return ESP_GSP_OK;
}

esp_gsp_err_t app_hello_post_reply(app_hello_handle_t handle, const char *text)
{
    if (!handle || !text || !text[0]) return ESP_GSP_ERR_INVALID_ARG;
    size_t len = strlen(text);
    if (len > 72) {
        len = 72;
        while (len && ((unsigned char)text[len] & 0xc0) == 0x80) --len;
    }
    char *copy = malloc(len + 1);
    if (!copy) return ESP_GSP_ERR_NO_MEM;
    memcpy(copy, text, len);
    copy[len] = '\0';
    free(swap_reply(handle, copy));
    return ESP_GSP_OK;
}

esp_gsp_err_t app_hello_trigger(app_hello_handle_t handle, leef_event_t event)
{
    if (!handle || event < LEEF_EVENT_SLEEP || event > LEEF_EVENT_RIGHT_HOLD)
        return ESP_GSP_ERR_INVALID_ARG;
    if(event==LEEF_EVENT_LEFT_HOLD||event==LEEF_EVENT_RIGHT_HOLD){file_ui_hold(handle->files,event==LEEF_EVENT_RIGHT_HOLD);return ESP_GSP_OK;}
    if (event == LEEF_EVENT_FILES) { file_ui_open(handle->files); return ESP_GSP_OK; }
    if (event == LEEF_EVENT_ACTION) { file_ui_action(handle->files); return ESP_GSP_OK; }
    switch (event) {
    case LEEF_EVENT_SLEEP: handle->state = LEEF_SLEEP; break;
    case LEEF_EVENT_WAKE: handle->state = LEEF_WAKE; break;
    case LEEF_EVENT_SAVED: handle->state = LEEF_SAVED; break;
    case LEEF_EVENT_FOUND: handle->state = LEEF_FOUND; break;
    default: return ESP_GSP_ERR_INVALID_ARG;
    }
    handle->tick = 0;
    handle->idle_age = 0;
    if (event == LEEF_EVENT_WAKE) {
        handle->orb_goal_x = handle->orb_x_q4 / 4 < 90 ? 116 : 62;
        handle->orb_goal_y = 42;
        handle->gaze_goal_x = handle->orb_goal_x < 90 ? -15 : 15;
        handle->gaze_goal_y = -7;
        handle->motion_tick = 0;
        handle->gaze_tick = 0;
    }
    draw(handle);
    return handle->last_error;
}

esp_gsp_err_t app_hello_create(esp_gsp_handle_t ui, app_hello_handle_t *out_handle)
{
    if (!ui || !out_handle) return ESP_GSP_ERR_INVALID_ARG;
    *out_handle = NULL;
    struct app_hello *app = calloc(1, sizeof(*app));
    if (!app) return ESP_GSP_ERR_NO_MEM;
#ifdef ESP_PLATFORM
    portMUX_INITIALIZE(&app->desktop_lock);
    app->desktop_shown.scene = UINT8_MAX;
#endif
    app->ui = ui;
    app->files = file_ui_create(ui);
    if (!app->files) {free(app);return ESP_GSP_ERR_NO_MEM;}
    app->pending_event = 0;
    app->shown_state = -1;
    app->shown_orb = -1;
    app->shown_x = -1;
    app->shown_y = -1;
    app->shown_eye_x = -100;
    app->shown_eye_y = -100;
    app->shown_closed = -1;
    app->shown_sleep = -1;
    app->orb_x_q4 = 90 * 4;
    app->orb_y_q4 = 56 * 4;
    app->orb_goal_x = 90;
    app->orb_goal_y = 56;
    app->rng = 0x4c454546u;
    app->blink_next = 70;
    draw(app);
    if (app->last_error != ESP_GSP_OK) {
        esp_gsp_err_t error = app->last_error;
        free(app);
        return error;
    }
    app->timer = esp_gsp_timer_create(ui, FRAME_MS, frame_tick, app);
    if (!app->timer) {
        free(app);
        return ESP_GSP_ERR_NO_MEM;
    }
    *out_handle = app;
    return ESP_GSP_OK;
}

bool app_hello_is_file_open(app_hello_handle_t handle)
{
    return handle && file_ui_active(handle->files);
}

esp_gsp_err_t app_hello_destroy(app_hello_handle_t *handle)
{
    if (!handle) return ESP_GSP_ERR_INVALID_ARG;
    struct app_hello *app = *handle;
    if (!app) return ESP_GSP_OK;
    esp_gsp_err_t error = esp_gsp_timer_delete(app->ui, app->timer);
    if (error != ESP_GSP_OK) return error;
    file_ui_destroy(app->files);
    free(swap_reply(app, NULL));
    free(app->reply_text);
    free(app);
    *handle = NULL;
    return ESP_GSP_OK;
}
