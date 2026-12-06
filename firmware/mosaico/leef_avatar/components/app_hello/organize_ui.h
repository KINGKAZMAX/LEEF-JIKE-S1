#pragma once
#include "esp_gsp.h"
#include "app_hello.h"
typedef struct organize_ui organize_ui_t;
organize_ui_t *organize_create(esp_gsp_handle_t ui);
void organize_destroy(organize_ui_t *s);
bool organize_active(organize_ui_t *s);
bool organize_open(organize_ui_t *s, bool desktop);
bool organize_show(organize_ui_t *s, leef_view_t view);
void organize_close(organize_ui_t *s);
void organize_key(organize_ui_t *s, int code, bool held);
void organize_pointer(organize_ui_t *s,int x,int y,bool down);
void organize_tick(organize_ui_t *s);
