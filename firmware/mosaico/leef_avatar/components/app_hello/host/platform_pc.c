// SPDX-License-Identifier: Apache-2.0
#include "app_hello.h"
#include "gsp_sim_bridge.h"

/* The bridge ABI has no caller context. Keep only its owned opaque handle here. */
static struct {
    app_hello_handle_t controller;
} backend;

esp_gsp_err_t gsp_bridge_app_init(esp_gsp_handle_t ui)
{
    esp_gsp_err_t err = app_hello_create(ui, &backend.controller);
    if (err == ESP_GSP_OK) err = app_hello_trigger(backend.controller, LEEF_EVENT_ACTION);
    return err;
}

void gsp_bridge_app_deinit(esp_gsp_handle_t ui)
{
    (void)ui;
    /* The bridge calls deinit after poll exits; no callbacks can use the state. */
    const esp_gsp_err_t err = app_hello_destroy(&backend.controller);
    (void)err;
}
