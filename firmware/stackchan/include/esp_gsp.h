#pragma once

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

/* Display calls used by the supplied LEEF controllers. Coordinates are 480 × 480. */
typedef struct LeefScreen *esp_gsp_handle_t;
typedef int gsp_component_key_t;
typedef enum { ESP_GSP_OK, ESP_GSP_ERR_INVALID_ARG, ESP_GSP_ERR_NO_MEM } esp_gsp_err_t;
typedef struct { int16_t x1, y1, x2, y2; } gsp_rect_t;
enum { ESP_GSP_CANVAS_PIXEL_RGB565 = 1 };
typedef struct {
    void *pixels;
    int stride_bytes, x, y, width, height, pixel_format;
} esp_gsp_canvas_surface_t;
typedef void (*gsp_timer_fn)(esp_gsp_handle_t, void *);
typedef void (*gsp_canvas_fn)(const esp_gsp_canvas_surface_t *, void *);
typedef void (*gsp_pointer_fn)(esp_gsp_handle_t, int32_t, int32_t, bool, void *);

esp_gsp_err_t esp_gsp_component_set_position(esp_gsp_handle_t, gsp_component_key_t, int, int);
esp_gsp_err_t esp_gsp_component_set_visible(esp_gsp_handle_t, gsp_component_key_t, bool);
esp_gsp_err_t esp_gsp_component_set_text(esp_gsp_handle_t, gsp_component_key_t, const char *);
esp_gsp_err_t esp_gsp_set_image(esp_gsp_handle_t, uint16_t, const void *, size_t);
esp_gsp_err_t leef_set_file_image(esp_gsp_handle_t, uint16_t, int page, const void *, size_t);
esp_gsp_err_t esp_gsp_canvas_set_draw_cb(esp_gsp_handle_t, uint16_t, gsp_canvas_fn, void *);
esp_gsp_err_t esp_gsp_canvas_invalidate(esp_gsp_handle_t, uint16_t);
esp_gsp_err_t esp_gsp_canvas_invalidate_dirty(esp_gsp_handle_t, uint16_t, gsp_rect_t);
esp_gsp_err_t esp_gsp_canvas_stop(esp_gsp_handle_t, uint16_t);
esp_gsp_err_t esp_gsp_set_pointer_observer(esp_gsp_handle_t, gsp_pointer_fn, void *);
void *esp_gsp_timer_create(esp_gsp_handle_t, unsigned, gsp_timer_fn, void *);
esp_gsp_err_t esp_gsp_timer_delete(esp_gsp_handle_t, void *);

#ifdef __cplusplus
}
#endif

