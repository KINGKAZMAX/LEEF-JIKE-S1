#include "camera.h"

#include <M5Unified.h>
#include <esp_camera.h>
#include <img_converters.h>

namespace leef {

namespace {

bool streaming;

bool initCamera(int buffers)
{
    camera_config_t config{};
    config.pin_pwdn = -1;
    config.pin_reset = -1;
    config.pin_xclk = -1; // The CoreS3 GC0308 uses its onboard oscillator.
    config.pin_sccb_sda = 12;
    config.pin_sccb_scl = 11;
    config.pin_d0 = 39;
    config.pin_d1 = 40;
    config.pin_d2 = 41;
    config.pin_d3 = 42;
    config.pin_d4 = 15;
    config.pin_d5 = 16;
    config.pin_d6 = 48;
    config.pin_d7 = 47;
    config.pin_vsync = 46;
    config.pin_href = 38;
    config.pin_pclk = 45;
    config.xclk_freq_hz = 20000000;
    config.pixel_format = PIXFORMAT_RGB565;
    config.frame_size = FRAMESIZE_QVGA;
    config.fb_count = buffers;
    config.fb_location = CAMERA_FB_IN_PSRAM;
    config.grab_mode = buffers > 1 ? CAMERA_GRAB_LATEST : CAMERA_GRAB_WHEN_EMPTY;
    config.sccb_i2c_port = -1;

    // The vendor's camera initializer takes the internal I2C bus for SCCB.
    M5.In_I2C.release();
    const bool initialized = esp_camera_init(&config) == ESP_OK;
    M5.In_I2C.begin();
    return initialized;
}

void deinitCamera()
{
    M5.In_I2C.release();
    esp_camera_deinit();
    M5.In_I2C.begin();
}

}

bool captureJpeg(uint8_t **data, size_t *size)
{
    *data = nullptr;
    *size = 0;
    if (streaming) {
        camera_fb_t *frame = esp_camera_fb_get();
        if (!frame) return false;
        const bool captured = frame2jpg(frame, 78, data, size);
        esp_camera_fb_return(frame);
        return captured;
    }
    if (!initCamera(1)) {
        deinitCamera();
        return false;
    }
    bool captured = false;
    if (auto *warmup = esp_camera_fb_get()) esp_camera_fb_return(warmup);
    if (auto *frame = esp_camera_fb_get()) {
        captured = frame2jpg(frame, 78, data, size);
        esp_camera_fb_return(frame);
    }
    deinitCamera();
    return captured;
}

bool startCameraStream()
{
    if (streaming) return true;
    if (!initCamera(2)) {
        deinitCamera();
        return false;
    }
    streaming = true;
    return true;
}

void stopCameraStream()
{
    if (!streaming) return;
    streaming = false;
    deinitCamera();
}

}
