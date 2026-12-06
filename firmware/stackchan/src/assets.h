#pragma once

#include <stddef.h>
#include <stdint.h>

namespace leef {

struct Blob {
    const uint8_t *data;
    size_t size;
};

struct Portrait {
    const char *name;
    Blob open, closed;
    uint16_t periodMs;
    float lift, sway, tilt, breath;
};

constexpr uint8_t portraitCount = 12;
constexpr int portraitTextureSize = 192;
extern const Portrait portraits[portraitCount];
extern const Blob wakeAudio, saveAudio, findAudio;

}

