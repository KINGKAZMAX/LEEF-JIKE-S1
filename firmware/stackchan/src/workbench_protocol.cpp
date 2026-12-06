#include "workbench_protocol.h"

#include "assets.h"
#include <cstdio>
#include <cstring>

namespace leef {
namespace {

int nibble(char c)
{
    if (c >= '0' && c <= '9') return c - '0';
    if (c >= 'a' && c <= 'f') return c - 'a' + 10;
    return -1;
}

bool byte(const char *text, uint8_t &value)
{
    const int high = nibble(text[0]);
    const int low = nibble(text[1]);
    if (high < 0 || low < 0) return false;
    value = static_cast<uint8_t>((high << 4) | low);
    return true;
}

uint32_t fromLittleEndian(const uint8_t *p)
{
    return uint32_t(p[0]) | uint32_t(p[1]) << 8 | uint32_t(p[2]) << 16 | uint32_t(p[3]) << 24;
}

bool validView(leef_view_t view)
{
    switch (view.scene) {
    case LEEF_VIEW_IDLE:
        return view.page == 0 && view.rules == 0;
    case LEEF_VIEW_FILE:
        return view.page < 49 && view.rules == 0;
    case LEEF_VIEW_DOWNLOADS:
    case LEEF_VIEW_DESKTOP: {
        const uint8_t pages[] = {1, 2, 3, 4, 10, 11, 12, 14, 15, 20, 21, 22, 30};
        if (view.rules > 7) return false;
        for (const auto page : pages) if (page == view.page) return true;
    }
    }
    return false;
}

}

bool parseRequest(const char *line, WireRequest &request)
{
    constexpr size_t payloadStart = 15;
    constexpr size_t legacyLength = 15;
    uint8_t data[20]{};
    const auto length = std::strlen(line);
    if ((length != payloadStart + 2 * legacyLength && length != payloadStart + 2 * sizeof(data)) ||
        std::strncmp(line, "LEEF1 ", 6) != 0 || line[14] != ' ') return false;
    const bool modern = length == payloadStart + 2 * sizeof(data);
    uint32_t id = 0;
    for (size_t i = 6; i < 14; ++i) {
        const int n = nibble(line[i]);
        if (n < 0) return false;
        id = id << 4 | uint32_t(n);
    }
    for (size_t i = 0; i < (modern ? sizeof(data) : legacyLength); ++i) {
        if (!byte(line + payloadStart + 2 * i, data[i])) return false;
    }
    const auto session = fromLittleEndian(data + 4);
    const leef_view_t view{data[1], data[2], data[3], data[12], data[13], data[14]};
    if (data[0] != (modern ? 2 : 1) || session == 0 || !validView(view) ||
        (modern && data[15] != UINT8_MAX && data[15] >= portraitCount)) return false;
    request = {id, session, fromLittleEndian(data + 8), view, data[0],
               modern ? data[15] : uint8_t(UINT8_MAX), fromLittleEndian(data + 16)};
    return true;
}

void formatReply(char *out, size_t size, uint32_t id, leef_view_t view,
                 uint32_t sequence, const uint8_t *keys, size_t count, const GestureReply *gestures)
{
    const int header = std::snprintf(out, size, "LEEF1 %08lx ", static_cast<unsigned long>(id));
    const size_t extra = gestures ? 6 + 7 * gestures->count : 0;
    if (header < 0 || size <= size_t(header) + 2 * (8 + count + extra)) return;
    const uint8_t data[] = {uint8_t(gestures ? 2 : 1), view.scene, view.page, view.rules,
                           uint8_t(sequence), uint8_t(sequence >> 8),
                           uint8_t(sequence >> 16), uint8_t(sequence >> 24)};
    size_t index = header;
    const char hex[] = "0123456789abcdef";
    const auto append = [&](uint8_t value) {
        out[index++] = hex[value >> 4];
        out[index++] = hex[value & 0x0f];
    };
    for (auto value : data) append(value);
    if (gestures) {
        append(gestures->portrait);
        append(count);
        for (unsigned shift = 0; shift < 32; shift += 8) append(gestures->sequence >> shift);
    }
    for (size_t i = 0; i < count; ++i) append(keys[i]);
    if (gestures) {
        for (size_t i = 0; i < gestures->count; ++i) {
            const auto &event = gestures->events[i];
            append(static_cast<uint8_t>(event.kind));
            append(event.startX);
            append(event.startY);
            append(event.endX);
            append(event.endY);
            append(event.duration);
            append(event.duration >> 8);
        }
    }
    out[index] = '\0';
}

}
