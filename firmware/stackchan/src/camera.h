#pragma once

#include <cstddef>
#include <cstdint>

namespace leef {

// On success the caller owns the JPEG and releases it with free().
// While the stream is running (face tracking), the current frame is used.
bool captureJpeg(uint8_t **data, size_t *size);

// Keep the camera running for face tracking. The internal I2C bus is handed
// back to M5Unified right after sensor setup; frames arrive over DMA only.
bool startCameraStream();
void stopCameraStream();

}
