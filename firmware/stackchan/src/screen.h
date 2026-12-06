#pragma once

#include "esp_gsp.h"

namespace leef {

constexpr int cardInset = 40;
constexpr int sourceSide = 480;
constexpr int screenSide = 240;
constexpr int displayWidth = screenSide + 2 * cardInset;
constexpr size_t maxQuestionBytes = 144;
constexpr size_t maxAnswerBytes = 288;

enum class MenuAction { Dismiss, Downloads, Desktop, Camera, Dialogue, Follow, Voice };
enum class VoiceState { Idle, Recording, Listening, Recognizing, Thinking, Playing, Unavailable, Offline, CameraUnavailable };

esp_gsp_handle_t startScreen();
void updateScreen(esp_gsp_handle_t, uint32_t now);
void forwardTouch(esp_gsp_handle_t, int x, int y, bool down);
void updateLinkIndicator(esp_gsp_handle_t, bool linked);
uint8_t portraitIndex(esp_gsp_handle_t);
void selectPortrait(esp_gsp_handle_t, uint8_t index, int direction, uint32_t now);
bool menuOpen(esp_gsp_handle_t);
void setMenuOpen(esp_gsp_handle_t, bool open);
void slideMenu(esp_gsp_handle_t, int direction, uint32_t now);
MenuAction menuAction(esp_gsp_handle_t);
void setVoiceState(esp_gsp_handle_t, VoiceState);
VoiceState voiceState(esp_gsp_handle_t);
void setVoiceLevel(esp_gsp_handle_t, uint8_t level);
bool cameraPreviewOpen(esp_gsp_handle_t);
void setCameraPreview(esp_gsp_handle_t, const uint8_t *, size_t);
bool dialogueOpen(esp_gsp_handle_t);
bool hasDialogueReply(esp_gsp_handle_t);
void setDialogueOpen(esp_gsp_handle_t, bool open);
void setDialogueTranscript(esp_gsp_handle_t, const char *text);
void setDialogueReply(esp_gsp_handle_t, const char *answer);
// Gaze in [-1, 1]; the portrait leans toward a tracked face.
void setGaze(esp_gsp_handle_t, float x, float y);
bool fileActionAt(esp_gsp_handle_t, int x, int y);
uint32_t frameRevision(esp_gsp_handle_t);
void readFrame(esp_gsp_handle_t, void *pixels);

}
