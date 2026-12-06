#pragma once

#include "app_hello.h"

namespace leef {

struct WireRequest {
    uint32_t id, session, ack;
    leef_view_t view;
    uint8_t version;
    uint8_t portrait;
    uint32_t gestureAck;
};

enum class GestureKind : uint8_t { Files = 1, Downloads, Desktop, Pointer };

struct RemoteGesture {
    GestureKind kind;
    uint8_t startX, startY, endX, endY;
    uint16_t duration;
};

struct GestureReply {
    uint8_t portrait;
    uint32_t sequence;
    const RemoteGesture *events;
    size_t count;
};

bool parseRequest(const char *line, WireRequest &request);
void formatReply(char *out, size_t size, uint32_t id, leef_view_t view,
                 uint32_t sequence, const uint8_t *keys, size_t count, const GestureReply *gestures = nullptr);

}

