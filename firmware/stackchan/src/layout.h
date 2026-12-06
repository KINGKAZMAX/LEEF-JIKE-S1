#pragma once

#include <stdint.h>

enum class Kind { Group, Rectangle, Image, Label };

struct Layout {
    Kind kind;
    int parent, x, y, w, h, radius;
    uint32_t color;
    bool visible, centered;
    const char *text;
};
