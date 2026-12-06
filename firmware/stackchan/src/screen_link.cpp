#include "screen_link.h"

#include <Arduino.h>
#include <esp_heap_caps.h>
#include <algorithm>
#include <cstdio>
#include <cstring>

namespace leef::screen_link {
namespace {

constexpr size_t frameWords = screenSide * screenSide;
constexpr size_t maxChunk = 4096;

uint16_t *pixels;
uint8_t *encoded;
size_t length;
uint32_t revision;

bool encode(esp_gsp_handle_t screen, uint32_t current)
{
    if (length && revision == current) return true;
    if (!pixels) pixels = static_cast<uint16_t *>(heap_caps_malloc(frameWords * sizeof(*pixels), MALLOC_CAP_SPIRAM));
    // A packet contains 1–128 words, with the high bit marking a repeated colour.
    if (!encoded) encoded = static_cast<uint8_t *>(heap_caps_malloc(frameWords * 3, MALLOC_CAP_SPIRAM));
    if (!pixels || !encoded) return false;
    readFrame(screen, pixels);
    auto *output = encoded;
    for (size_t first = 0, next; first < frameWords; first = next) {
        const size_t limit = std::min(frameWords, first + 128);
        next = first + 1;
        while (next < limit && pixels[next] == pixels[first]) ++next;
        if (next - first > 1) {
            *output++ = uint8_t(0x80 | (next - first - 1));
            std::memcpy(output, pixels + first, sizeof(*pixels));
            output += sizeof(*pixels);
        } else {
            while (next < limit && (next + 1 == frameWords || pixels[next] != pixels[next + 1])) ++next;
            *output++ = uint8_t(next - first - 1);
            const size_t bytes = (next - first) * sizeof(*pixels);
            std::memcpy(output, pixels + first, bytes);
            output += bytes;
        }
    }
    length = output - encoded;
    revision = current;
    return true;
}

}

bool command(const char *line, esp_gsp_handle_t screen)
{
    if (std::strncmp(line, "LEEFM FRAME ", 12) == 0) {
        unsigned long after = 0;
        int end = 0;
        if (std::sscanf(line + 12, "%lu%n", &after, &end) != 1 || line[12 + end]) {
            Serial.println("LEEFM ERR");
        } else {
            const auto current = frameRevision(screen);
            if (current == after) Serial.println("LEEFM SAME");
            else if (!encode(screen, current)) Serial.println("LEEFM ERR");
            else {
                char reply[48];
                std::snprintf(reply, sizeof(reply), "LEEFM FRAME %lu %lu",
                              static_cast<unsigned long>(revision), static_cast<unsigned long>(length));
                Serial.println(reply);
            }
        }
    } else if (std::strncmp(line, "LEEFM PIXELS ", 13) == 0) {
        unsigned long requested = 0, offset = 0, count = 0;
        int end = 0;
        if (std::sscanf(line + 13, "%lu %lu %lu%n", &requested, &offset, &count, &end) != 3 ||
            line[13 + end] || requested != revision || offset >= length || !count || count > maxChunk) {
            Serial.println("LEEFM ERR");
        } else {
            const size_t amount = std::min<size_t>(count, length - offset);
            char reply[32];
            std::snprintf(reply, sizeof(reply), "LEEFM DATA %lu", static_cast<unsigned long>(amount));
            Serial.println(reply);
            Serial.write(encoded + offset, amount);
        }
    } else {
        return false;
    }
    return true;
}

}
