#pragma once

#include "screen.h"

namespace leef::media {

constexpr unsigned sampleRate = 16000;

void begin(esp_gsp_handle_t screen);
void takePhoto();
void startRecording(bool dialogue, uint32_t now, bool withPhoto = false);
void dialogueTap(uint32_t now);
void closeDialogue();
void replayReply(uint32_t now);
bool audioBusy();
void update(uint32_t now);
bool command(const char *line, uint32_t now);
bool receive(uint8_t byte, uint32_t now);

}
