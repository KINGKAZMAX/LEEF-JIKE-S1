#include <Arduino.h>
#include <M5Unified.h>
#include <M5StackChan.h>
#include "app_hello.h"
#include "assets.h"
#include "follow.h"
#include "media.h"
#include "screen.h"
#include "screen_link.h"
#include "workbench_protocol.h"

#include <algorithm>
#include <cstdio>
#include <cstdlib>
#include <cstring>

SET_LOOP_TASK_STACK_SIZE(24576)

namespace {

namespace media = leef::media;
constexpr uint32_t holdMs = 550;
constexpr uint32_t leaseMs = 2500;
constexpr int swipePixels = 30;
constexpr size_t gestureCapacity = 8;
esp_gsp_handle_t screen;
app_hello_handle_t app;
m5::TouchSensor_Class topTouch;
uint32_t lastSync;
uint32_t gestureOwner, gestureSequence;
size_t gestureCount;
leef::RemoteGesture gestures[gestureCapacity];
bool connected, modernLink;
bool screenPressed;

void action(leef_event_t event)
{
    if (event >= LEEF_EVENT_FILES && app_hello_desktop_key(app, event)) return;
    if (app_hello_trigger(app, event) != ESP_GSP_OK) return;
    const leef::Blob *audio = nullptr;
    switch (event) {
    case LEEF_EVENT_WAKE: audio = &leef::wakeAudio; break;
    case LEEF_EVENT_SAVED: audio = &leef::saveAudio; break;
    case LEEF_EVENT_FOUND: audio = &leef::findAudio; break;
    default: break;
    }
    if (audio && !media::audioBusy() && M5.Speaker.isEnabled()) {
        M5.Speaker.playRaw(reinterpret_cast<const int16_t *>(audio->data), audio->size / 2,
                           media::sampleRate, false, 1, 0, true);
    }
}

void key(bool right, bool held)
{
    action(right ? (held ? LEEF_EVENT_RIGHT_HOLD : LEEF_EVENT_FILES)
                 : (held ? LEEF_EVENT_LEFT_HOLD : LEEF_EVENT_ACTION));
}

bool enqueueGesture(leef::RemoteGesture event)
{
    if (!connected || !modernLink) return false;
    if (gestureCount < gestureCapacity) {
        gestures[gestureCount++] = event;
        ++gestureSequence;
    }
    return true;
}

void openWorkflow(leef::GestureKind kind)
{
    leef::setMenuOpen(screen, false);
    if (enqueueGesture({kind, 0, 0, 0, 0, 0})) return;
    switch (kind) {
    case leef::GestureKind::Files: action(LEEF_EVENT_FILES); break;
    case leef::GestureKind::Downloads: action(LEEF_EVENT_ACTION); break;
    case leef::GestureKind::Desktop: action(LEEF_EVENT_LEFT_HOLD); break;
    case leef::GestureKind::Pointer: break;
    }
}

void changePortrait(int direction, uint32_t now)
{
    const auto next = uint8_t((leef::portraitIndex(screen) + leef::portraitCount + direction) % leef::portraitCount);
    leef::selectPortrait(screen, next, direction, now);
    app_hello_trigger(app, LEEF_EVENT_WAKE);
}

void activateMenu(uint32_t now)
{
    const auto selected = leef::menuAction(screen);
    leef::setMenuOpen(screen, false);
    switch (selected) {
    case leef::MenuAction::Downloads: openWorkflow(leef::GestureKind::Downloads); break;
    case leef::MenuAction::Desktop: openWorkflow(leef::GestureKind::Desktop); break;
    case leef::MenuAction::Camera: media::takePhoto(); break;
    case leef::MenuAction::Dialogue: media::startRecording(true, now); break;
    case leef::MenuAction::Follow: leef::follow::start(); break;
    case leef::MenuAction::Voice: media::startRecording(false, now); break;
    case leef::MenuAction::Dismiss: break;
    }
}

void touchSample(bool down, int x, int y, uint32_t now)
{
    static bool onCard, remoteCard;
    static int startX, startY, lastX, lastY;
    static uint32_t downAt;
    if (down) {
        lastX = x;
        lastY = y;
        if (!screenPressed) {
            screenPressed = true;
            startX = lastX;
            startY = lastY;
            downAt = now;
            onCard = app_hello_is_file_open(app);
            remoteCard = onCard && connected && modernLink;
        }
        if (onCard && !remoteCard) leef::forwardTouch(screen, lastX, lastY, true);
        return;
    }
    if (!screenPressed) return;
    screenPressed = false;
    const uint32_t duration = now - downAt;
    const int dx = lastX - startX;
    const int dy = lastY - startY;
    const int distance = std::max(abs(dx), abs(dy));
    if (onCard) {
        const bool activate = distance < 15 && duration < holdMs && leef::fileActionAt(screen, lastX, lastY);
        if (remoteCard) {
            if (activate) {
                key(false, true);
            } else {
                const auto cardX = [](int x) { return uint8_t(std::clamp(x - leef::cardInset, 0, leef::screenSide - 1)); };
                enqueueGesture({leef::GestureKind::Pointer, cardX(startX), uint8_t(startY),
                                cardX(lastX), uint8_t(lastY), uint16_t(std::min(duration, 5000u))});
            }
        } else {
            leef::forwardTouch(screen, lastX, lastY, false);
            if (activate) action(LEEF_EVENT_ACTION);
        }
        return;
    }

    const bool swipeBack = dy <= -swipePixels && abs(dy) > abs(dx);
    const bool swipeDown = dy >= swipePixels && abs(dy) > abs(dx);
    const bool horizontal = abs(dx) >= swipePixels && abs(dx) >= abs(dy);
    if (leef::cameraPreviewOpen(screen)) {
        if (swipeBack) {
            leef::setCameraPreview(screen, nullptr, 0);
        } else if (swipeDown) {
            media::takePhoto();
        } else if (distance < 15) {
            media::startRecording(true, now, true);
        }
    } else if (leef::dialogueOpen(screen)) {
        if (swipeBack) {
            media::closeDialogue();
        } else if (swipeDown && leef::hasDialogueReply(screen)) {
            media::replayReply(now);
        } else if (distance < 15) {
            if (leef::hasDialogueReply(screen)) media::startRecording(true, now);
            else media::dialogueTap(now);
        }
    } else if (leef::follow::active() && !leef::menuOpen(screen)) {
        // Tracking: tap to talk, swipe up to stop, swipe down for the cards.
        if (swipeBack) leef::follow::stop();
        else if (swipeDown) leef::setMenuOpen(screen, true);
        else if (horizontal) changePortrait(dx < 0 ? 1 : -1, now);
        else if (distance < 15 && duration < holdMs) media::startRecording(true, now);
    } else if (leef::menuOpen(screen)) {
        if (horizontal) leef::slideMenu(screen, dx < 0 ? 1 : -1, now);
        else if (swipeBack) leef::setMenuOpen(screen, false);
        else if (distance < 15) activateMenu(now);
    } else if (distance >= swipePixels) {
        if (abs(dx) >= abs(dy)) changePortrait(dx < 0 ? 1 : -1, now);
        else if (dy < 0) openWorkflow(leef::GestureKind::Files);
        else leef::setMenuOpen(screen, true);
    } else if (distance < 15 && duration < holdMs) {
        action(LEEF_EVENT_WAKE);
    }
}

void displayTouch(uint32_t now)
{
    if (M5.Touch.getCount() && M5.Touch.getDetail().isPressed()) {
        const auto &touch = M5.Touch.getDetail();
        touchSample(true, std::clamp(int(touch.x), 0, leef::displayWidth - 1),
                    std::clamp(int(touch.y), 0, leef::screenSide - 1), now);
    } else {
        touchSample(false, 0, 0, now);
    }
}

bool webTouch(const char *line, uint32_t now)
{
    constexpr char prefix[] = "LEEFM INPUT ";
    if (std::strncmp(line, prefix, sizeof(prefix) - 1) != 0) return false;
    const char *args = line + sizeof(prefix) - 1;
    int x0, y0, x1, y1, duration, end = 0;
    if (std::sscanf(args, "%d %d %d %d %d%n", &x0, &y0, &x1, &y1, &duration, &end) != 5 ||
        args[end] || std::min({x0, y0, x1, y1, duration}) < 0 ||
        std::max(x0, x1) >= leef::displayWidth || std::max(y0, y1) >= leef::screenSide || duration > 5000) {
        Serial.println("LEEFM ERR");
    } else if (screenPressed) {
        Serial.println("LEEFM BUSY");
    } else {
        Serial.println("LEEFM OK");
        touchSample(true, x0, y0, now - duration);
        touchSample(true, x1, y1, now);
        touchSample(false, x1, y1, now);
    }
    return true;
}

void sensorTouch(uint32_t now)
{
    static uint32_t sampled, downAt;
    static int zone = -1;
    static bool swiped;
    if (now - sampled < 15) return;
    sampled = now;
    topTouch.update();
    const auto &points = topTouch.getIntensities();
    const auto strongest = std::max_element(points.begin(), points.end());
    if (*strongest) {
        if (zone < 0) {
            zone = int(strongest - points.begin());
            downAt = now;
            swiped = false;
        }
        if (topTouch.wasSwiped()) {
            const bool forward = topTouch.wasSwipedForward();
            if (app_hello_is_file_open(app)) key(forward, false);
            else changePortrait(forward ? 1 : -1, now);
            swiped = true;
        }
        return;
    }
    if (zone < 0) return;
    if (!swiped && now - downAt >= 45) {
        const bool held = now - downAt >= holdMs;
        if (zone == 1) {
            if (!app_hello_is_file_open(app)) action(held ? LEEF_EVENT_SLEEP : LEEF_EVENT_WAKE);
        } else if (app_hello_is_file_open(app)) {
            key(zone == 2, held);
        } else {
            openWorkflow(held ? leef::GestureKind::Desktop :
                         zone == 2 ? leef::GestureKind::Files : leef::GestureKind::Downloads);
        }
    }
    zone = -1;
}

void handleSerialLine(const char *line, uint32_t now)
{
    if (webTouch(line, now) || leef::screen_link::command(line, screen) || media::command(line, now) ||
        leef::follow::command(line)) return;
    if (std::strcmp(line, "LEEF1 PING") == 0) {
        Serial.println("LEEF1 READY");
        return;
    }
    if (std::strcmp(line, "LEEF1 EVENT WAKE") == 0) {
        action(LEEF_EVENT_WAKE);
        return;
    }
    if (std::strcmp(line, "LEEF1 EVENT SAVED") == 0) {
        action(LEEF_EVENT_SAVED);
        return;
    }
    if (std::strcmp(line, "LEEF1 EVENT FOUND") == 0) {
        action(LEEF_EVENT_FOUND);
        return;
    }
    leef::WireRequest request;
    if (!leef::parseRequest(line, request)) return;
    leef_view_t shown;
    uint32_t sequence;
    uint8_t keys[LEEF_DESKTOP_KEY_QUEUE];
    const size_t count = app_hello_sync_desktop(app, request.view, request.session, request.ack,
                                               &shown, &sequence, keys);
    modernLink = request.version == 2;
    if (modernLink) {
        if (!connected || now - lastSync >= leaseMs || gestureOwner != request.session) {
            gestureOwner = request.session;
            gestureSequence = 0;
            gestureCount = 0;
        } else if (gestureCount && request.gestureAck <= gestureSequence) {
            const auto first = gestureSequence - gestureCount + 1;
            if (request.gestureAck >= first) {
                const auto handled = request.gestureAck - first + 1;
                std::move(gestures + handled, gestures + gestureCount, gestures);
                gestureCount -= handled;
            }
        }
        if (request.portrait != UINT8_MAX && request.portrait != leef::portraitIndex(screen)) {
            leef::selectPortrait(screen, request.portrait, 1, now);
            app_hello_trigger(app, LEEF_EVENT_WAKE);
        }
    }
    if (request.view.scene != LEEF_VIEW_IDLE) {
        leef::setMenuOpen(screen, false);
        if (leef::cameraPreviewOpen(screen)) leef::setCameraPreview(screen, nullptr, 0);
        if (leef::dialogueOpen(screen)) media::closeDialogue();
    }
    const leef::GestureReply touch{leef::portraitIndex(screen), gestureSequence, gestures, gestureCount};
    char response[180]{};
    leef::formatReply(response, sizeof(response), request.id, shown, sequence, keys, count, modernLink ? &touch : nullptr);
    Serial.println(response);
    connected = true;
    lastSync = now;
}

void readSerial(uint32_t now)
{
    static char line[64];
    static size_t length;
    static bool tooLong;
    for (int budget = 1024; budget > 0 && Serial.available(); --budget) {
        const auto byte = uint8_t(Serial.read());
        if (media::receive(byte, now)) continue;
        const auto ch = char(byte);
        if (ch == '\r') continue;
        if (ch == '\n') {
            line[length] = '\0';
            if (!tooLong) handleSerialLine(line, now);
            length = 0;
            tooLong = false;
        } else if (!tooLong && length < sizeof(line) - 1) {
            line[length++] = ch;
        } else {
            tooLong = true;
        }
    }
}

}

void setup()
{
    Serial.begin(115200);
    auto config = M5.config();
    config.internal_mic = true;
    M5.begin(config);
    M5.Mic.end();
    if (M5.Display.width() != leef::displayWidth) M5.Display.setRotation(1);
    M5.Display.setBrightness(160);
    M5.Speaker.setVolume(45);
    if (M5.Display.width() != leef::displayWidth || M5.Display.height() != leef::screenSide ||
        !psramFound() || !(screen = leef::startScreen()) || app_hello_create(screen, &app) != ESP_GSP_OK) {
        M5.Display.setTextColor(TFT_WHITE, TFT_BLACK);
        M5.Display.drawString("LEEF: CoreS3 display / PSRAM init failed", 4, 8);
        Serial.println("LEEF1 ERROR display or PSRAM initialization");
        return;
    }
    // Initialize the official capacitive sensor without invoking servo initialization.
    topTouch.begin();
    media::begin(screen);
    Serial.println("LEEF1 READY");
}

void loop()
{
    if (app) {
        const uint32_t now = millis();
        media::update(now);
        readSerial(now);
        connected = connected && now - lastSync < leaseMs;
        M5.update();
        displayTouch(now);
        sensorTouch(now);
        leef::follow::update(screen, now, [] { action(LEEF_EVENT_WAKE); });
        leef::updateLinkIndicator(screen, connected);
        leef::updateScreen(screen, now);
    }
    delay(4);
}
