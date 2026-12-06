#pragma once
#include "esp_gsp.h"
#include "app_hello.h"
typedef struct file_ui file_ui_t;
file_ui_t *file_ui_create(esp_gsp_handle_t ui);
void file_ui_destroy(file_ui_t *state);
void file_ui_open(file_ui_t *state);
void file_ui_action(file_ui_t *state);
void file_ui_hold(file_ui_t *state,bool right);
void file_ui_tick(file_ui_t *state);
bool file_ui_active(file_ui_t *state);
bool file_ui_show_desktop_view(file_ui_t *state, leef_view_t view);
void file_ui_release_desktop(file_ui_t *state);
