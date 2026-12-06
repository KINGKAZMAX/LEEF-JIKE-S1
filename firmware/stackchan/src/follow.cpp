#include "follow.h"

#include "camera.h"
#include "screen.h"

#include <M5Unified.h>
#include <M5StackChan.h>
#include <Preferences.h>
#include <esp_camera.h>
#include "human_face_detect_mnp01.hpp"
#include "human_face_detect_msr01.hpp"

#include <algorithm>
#include <cmath>
#include <cstring>

namespace {

// Exposes the BSP's protected bring-up so servos start only when first needed.
struct Bsp : m5::M5StackChan_Class {
    void bringUp()
    {
        io_expander_init();
        servo_init();
    }
};

constexpr int yawLimit = 700;           // 0.1 deg, kept well inside the BSP's ±1280
constexpr int pitchMin = 0, pitchMax = 450;
constexpr int pitchRest = 120;
constexpr uint32_t faceFreshMs = 450;
constexpr uint32_t lostMs = 2500;
constexpr uint32_t greetAfterMs = 6000;

bool servosReady;
volatile bool tracking;
TaskHandle_t worker;
SemaphoreHandle_t done;
portMUX_TYPE faceLock = portMUX_INITIALIZER_UNLOCKED;
float faceX, faceY;
uint32_t faceAt, frames;
int yaw, pitch = pitchRest;
int yawSign = 1;
uint32_t lastSeen, lastCommand, lastGesture, absentSince;
leef::VoiceState lastVoice = leef::VoiceState::Idle;
uint32_t voiceSince;

bool ensureServos()
{
    if (servosReady) return true;
    static_cast<Bsp &>(M5StackChan).bringUp();
    servosReady = true;
    Preferences prefs;
    if (prefs.begin("leef", true)) {
        yawSign = prefs.getChar("yawsign", 1) < 0 ? -1 : 1;
        prefs.end();
    }
    M5StackChan.Motion.move(0, pitchRest, 300);
    return true;
}

void moveHead(int y, int p, int speed)
{
    yaw = std::clamp(y, -yawLimit, yawLimit);
    pitch = std::clamp(p, pitchMin, pitchMax);
    M5StackChan.Motion.move(yaw, pitch, speed);
}

void detectTask(void *)
{
    HumanFaceDetectMSR01 first(0.1F, 0.5F, 10, 0.2F);
    HumanFaceDetectMNP01 second(0.5F, 0.3F, 5);
    while (tracking) {
        camera_fb_t *frame = esp_camera_fb_get();
        if (!frame) {
            vTaskDelay(pdMS_TO_TICKS(30));
            continue;
        }
        const std::vector<int> shape{int(frame->height), int(frame->width), 3};
        auto *pixels = reinterpret_cast<uint16_t *>(frame->buf);
        auto &candidates = first.infer(pixels, shape);
        auto &faces = second.infer(pixels, shape, candidates);
        int best = -1;
        float bx = 0, by = 0;
        for (auto &face : faces) {
            const int area = (face.box[2] - face.box[0]) * (face.box[3] - face.box[1]);
            if (area > best) {
                best = area;
                bx = (face.box[0] + face.box[2]) / float(frame->width) - 1.0f;
                by = (face.box[1] + face.box[3]) / float(frame->height) - 1.0f;
            }
        }
        esp_camera_fb_return(frame);
        portENTER_CRITICAL(&faceLock);
        ++frames;
        if (best > 0) {
            faceX = bx;
            faceY = by;
            faceAt = millis();
        }
        portEXIT_CRITICAL(&faceLock);
        vTaskDelay(pdMS_TO_TICKS(5));
    }
    xSemaphoreGive(done);
    vTaskDelete(nullptr);
}

void voiceGestures(esp_gsp_handle_t screen, uint32_t now, bool faceFresh)
{
    using leef::VoiceState;
    const auto voice = leef::voiceState(screen);
    if (voice != lastVoice) {
        lastVoice = voice;
        voiceSince = now;
        lastGesture = 0;
        if (voice == VoiceState::Idle && !tracking && servosReady) moveHead(0, pitchRest, 250);
    }
    if (voice == VoiceState::Idle || now - lastGesture < 260) return;
    if (!ensureServos()) return;
    lastGesture = now;
    const uint32_t t = now - voiceSince;
    switch (voice) {
    case VoiceState::Recording:
    case VoiceState::Listening:
        // Lean in slightly toward the speaker.
        if (!faceFresh) moveHead(yaw, pitchRest + 90, 300);
        break;
    case VoiceState::Recognizing:
    case VoiceState::Thinking:
        // Tilt up and glance side to side while thinking.
        moveHead((t / 900) % 2 ? 140 : -140, pitchRest + 160, 220);
        leef::setGaze(screen, (t / 900) % 2 ? 0.35f : -0.35f, -0.6f);
        break;
    case VoiceState::Playing: {
        // Nod along while speaking.
        const int base = faceFresh ? pitch : pitchRest + 60;
        const int beat = (t / 260) % 2 ? 70 : -20;
        M5StackChan.Motion.move(yaw, std::clamp(base + beat, pitchMin, pitchMax), 600);
        break;
    }
    case VoiceState::Unavailable:
    case VoiceState::Offline:
    case VoiceState::CameraUnavailable:
        // Shake the head once.
        moveHead((t / 220) % 2 ? 160 : -160, pitchRest, 600);
        if (t > 900) moveHead(0, pitchRest, 300);
        break;
    default: break;
    }
}

}

namespace leef::follow {

bool active() { return tracking; }

void start()
{
    if (tracking) return;
    ensureServos();
    if (!startCameraStream()) {
        Serial.println("LEEF1 FOLLOW CAMERA FAIL");
        return;
    }
    if (!done) done = xSemaphoreCreateBinary();
    tracking = true;
    absentSince = lastSeen = millis();
    if (xTaskCreatePinnedToCore(detectTask, "leef-face", 12288, nullptr, 3, &worker, 0) != pdPASS) {
        tracking = false;
        stopCameraStream();
        return;
    }
    Serial.println("LEEF1 FOLLOW ON");
}

void stop()
{
    if (!tracking) return;
    tracking = false;
    xSemaphoreTake(done, pdMS_TO_TICKS(2000));
    stopCameraStream();
    moveHead(0, pitchRest, 250);
    Serial.println("LEEF1 FOLLOW OFF");
}

void update(esp_gsp_handle_t screen, uint32_t now, void (*greet)())
{
    float x, y;
    uint32_t seen;
    portENTER_CRITICAL(&faceLock);
    x = faceX;
    y = faceY;
    seen = faceAt;
    portEXIT_CRITICAL(&faceLock);
    const bool fresh = tracking && seen && now - seen < faceFreshMs;

    if (tracking && now - lastCommand >= 90) {
        lastCommand = now;
        if (fresh) {
            if (now - lastSeen > greetAfterMs && greet) greet();
            lastSeen = now;
            // Proportional step with a small dead zone; the camera turns with the head.
            const float dx = std::fabs(x) < 0.08f ? 0.0f : x;
            const float dy = std::fabs(y) < 0.10f ? 0.0f : y;
            moveHead(yaw - int(yawSign * dx * 110.0f), pitch - int(dy * 70.0f), 450);
            setGaze(screen, x, y);
        } else if (now - lastSeen > lostMs) {
            // Drift back to centre and look around gently.
            const float scan = std::sin(float(now % 9000) / 9000.0f * 6.2831853f);
            moveHead(int(yaw * 0.9f + scan * 25.0f), pitch + (pitchRest - pitch) / 8, 200);
            setGaze(screen, scan * 0.4f, 0.0f);
        }
    } else if (!tracking) {
        setGaze(screen, 0, 0);
    }
    voiceGestures(screen, now, fresh);
}

bool command(const char *line)
{
    if (std::strcmp(line, "LEEF1 FOLLOW FLIP") == 0) {
        yawSign = -yawSign;
        Preferences prefs;
        if (prefs.begin("leef", false)) {
            prefs.putChar("yawsign", int8_t(yawSign));
            prefs.end();
        }
        Serial.printf("LEEF1 FOLLOW SIGN %d\n", yawSign);
        return true;
    }
    if (std::strcmp(line, "LEEF1 FOLLOW STATUS") == 0) {
        portENTER_CRITICAL(&faceLock);
        const float x = faceX, y = faceY;
        const uint32_t at = faceAt, count = frames;
        portEXIT_CRITICAL(&faceLock);
        Serial.printf("LEEF1 FOLLOW %s frames=%u face=%.2f,%.2f age=%u yaw=%d pitch=%d sign=%d\n",
                      tracking ? "ON" : "OFF", unsigned(count), x, y, unsigned(millis() - at), yaw, pitch, yawSign);
        return true;
    }
    if (std::strcmp(line, "LEEF1 FOLLOW START") == 0) { start(); return true; }
    if (std::strcmp(line, "LEEF1 FOLLOW STOP") == 0) { stop(); return true; }
    return false;
}

}
