#include "screen.h"

#include "assets.h"
#include "bundle_gsp.h"
#include "screen_layout.h"

#include <M5Unified.h>
#include <esp_heap_caps.h>
#include <esp_system.h>
#include <algorithm>
#include <cmath>
#include <cstdio>
#include <cstring>
#include <iterator>

namespace {

struct Layer {
    int x, y;
    bool visible;
    char text[96];
};

struct Timer {
    uint32_t interval, due;
    gsp_timer_fn callback;
    void *context;
};

constexpr gsp_rect_t fullSurface{0, 0, leef::sourceSide, leef::sourceSide};
constexpr int emptyLayer = -1;
constexpr int portraitBottom = 185;
constexpr uint32_t portraitIntervalMs = 40;
constexpr int fileActionInset = 36;
constexpr int fileActionTop = 56;
constexpr int fileActionHeight = 49;
constexpr int screenCenter = leef::screenSide / 2;
constexpr int speechLineHeight = 17;
constexpr int speechRows = 5;
struct MenuItem {
    leef::MenuAction action;
    const char *label;
};
constexpr MenuItem menuItems[] = {
    {leef::MenuAction::Downloads, "下载整理"},
    {leef::MenuAction::Desktop, "桌面整理"},
    {leef::MenuAction::Camera, "拍照"},
    {leef::MenuAction::Dialogue, "语音对话"},
    {leef::MenuAction::Follow, "跟随"},
    {leef::MenuAction::Voice, "语音自检"},
};

}

struct LeefScreen {
    Layer layers[std::size(leefLayout)];
    Timer timers[2];
    M5Canvas screen{&M5.Display};
    M5Canvas frames[2];
    M5Canvas openPortrait;
    M5Canvas closedPortrait;
    uint16_t *canvasNative;
    uint16_t *canvasScaled;
    gsp_rect_t canvasDirty;
    gsp_canvas_fn canvasCallback;
    void *canvasContext;
    gsp_pointer_fn pointer;
    void *pointerContext;
    int front = emptyLayer;
    uint32_t portraitDrawnAt = 0;
    uint32_t portraitSelectedAt = 0;
    uint32_t renderedAt = 0, frameRevision = 0;
    float expressionScale = 0.0f;
    int portraitDirection = 0;
    uint8_t portrait = 0;
    uint8_t menuIndex = 0, voiceLevel = 0;
    int menuDirection = 0;
    uint32_t menuMovedAt = 0, photoTakenAt = 0, voiceChangedAt = 0;
    leef::VoiceState voice = leef::VoiceState::Idle;
    const uint8_t *photo = nullptr;
    size_t photoLength = 0;
    float gazeX = 0, gazeY = 0, gazeTargetX = 0, gazeTargetY = 0;
    char transcript[leef::maxQuestionBytes + 1]{};
    char answer[leef::maxAnswerBytes + 1]{};
    bool dialogue = false;
    bool frameReady[2];
    int filePage[2] = {-1, -1};
    bool dirty = true;
    bool linked = false;
    bool menu = false;
};

namespace {

int half(int value) { return value / 2; }

const char *fileActionLabel(int page)
{
    switch (page) {
    case 6: case 7: case 43: case 48: return "恢复工作情境";
    case 9: case 10: case 11: case 12: case 45: case 46: return "复制文件路径";
    default: return nullptr;
    }
}

bool loadPortrait(LeefScreen &ui, uint8_t index)
{
    const auto &portrait = leef::portraits[index];
    ui.openPortrait.fillSprite(0x000000u);
    ui.closedPortrait.fillSprite(0x000000u);
    return ui.openPortrait.drawPng(portrait.open.data, portrait.open.size, 0, 0) &&
           ui.closedPortrait.drawPng(portrait.closed.data, portrait.closed.size, 0, 0);
}

bool initPortrait(LeefScreen &ui)
{
    for (auto *portrait : {&ui.openPortrait, &ui.closedPortrait}) {
        portrait->setColorDepth(16);
        portrait->setPsram(true);
        if (!portrait->createSprite(leef::portraitTextureSize, leef::portraitTextureSize)) return false;
        portrait->setPivot(leef::portraitTextureSize / 2, leef::portraitTextureSize / 2);
    }
    return loadPortrait(ui, ui.portrait);
}

float wave(float phase)
{
    constexpr float turn = 6.2831853f;
    return std::sin(phase * turn);
}

void drawPortrait(LeefScreen &ui, uint32_t now)
{
    const auto &orb = ui.layers[GSP_LEEF_OBJ_KEY_ORB];
    const uint32_t elapsed = now - ui.portraitSelectedAt;
    const bool asleep = !ui.dialogue && ui.voice == leef::VoiceState::Idle && ui.layers[GSP_LEEF_OBJ_KEY_ORB_SLEEP].visible;
    const bool excited = !ui.dialogue && ui.layers[GSP_LEEF_OBJ_KEY_ORB_LARGE].visible;
    const bool holdingReply = ui.dialogue && ui.voice == leef::VoiceState::Idle && ui.answer[0];
    const float ease = std::min(0.75f, float(now - ui.portraitDrawnAt) / 140.0f);
    const float target = asleep ? -0.040f : excited || ui.voice == leef::VoiceState::Playing ? 0.050f : 0.0f;
    ui.expressionScale = holdingReply ? 0.0f : ui.expressionScale + (target - ui.expressionScale) * ease;
    ui.portraitDrawnAt = now;
    ui.gazeX += (ui.gazeTargetX - ui.gazeX) * ease * 0.5f;
    ui.gazeY += (ui.gazeTargetY - ui.gazeY) * ease * 0.5f;

    const auto &motion = leef::portraits[ui.portrait];
    const uint32_t period = asleep ? motion.periodMs * 3 / 2 : motion.periodMs;
    const float phase = holdingReply ? 0.0f : float(elapsed % period) / float(period);
    const float activity = asleep ? 0.42f : 1.0f;
    const float breath = wave(2.0f * phase) * motion.breath;
    const float lift = motion.lift * activity * wave(phase);
    const float sway = holdingReply ? 0.0f : wave(phase + 0.23f);
    const float entering = 1.0f - std::min(1.0f, float(elapsed) / 200.0f);
    const float x = screenCenter + motion.sway * sway * activity +
                    (ui.dialogue ? 0.0f : ui.portraitDirection * 25.0f * entering * entering + 0.035f * (orb.x - 90) + 24.0f * ui.gazeX);
    const float y = (ui.dialogue ? 81.0f : 100.0f) - (ui.dialogue ? 0.55f : 1.0f) * lift
                    - 100.0f * ui.expressionScale + (ui.dialogue ? 0.0f : 10.0f * ui.gazeY);
    const float scale = ui.dialogue ? 0.63f : 0.754f;
    const float zoomX = scale + 0.55f * breath + ui.expressionScale;
    const float zoomY = scale + 0.003f + breath + ui.expressionScale;

    if (!ui.dialogue) {
        const int shadowWidth = int(41.0f - lift * 0.55f);
        ui.screen.fillEllipse(int(x), 176, shadowWidth, 5, 0x0d0a1bu);
        ui.screen.fillEllipse(int(x), 176, shadowWidth - 10, 3, 0x17102fu);
    }

    const unsigned age = holdingReply ? 0 : elapsed % period;
    const unsigned blinkStart = period * 55 / 100;
    const bool doubleBlink = ui.portrait == 2 && age >= blinkStart + 260 && age < blinkStart + 380;
    const bool blink = !excited && ((age >= blinkStart && age < blinkStart + 140) || doubleBlink);
    auto &portrait = asleep || blink ? ui.closedPortrait : ui.openPortrait;
    portrait.pushRotateZoomWithAA(&ui.screen, x, y, sway * motion.tilt * activity, zoomX, zoomY, 0x000000u);
}

void scaleCanvas(LeefScreen &ui)
{
    const gsp_rect_t updated = ui.canvasDirty;
    if (updated.x2 <= updated.x1 || updated.y2 <= updated.y1) return;
    const esp_gsp_canvas_surface_t surface{
        ui.canvasNative + updated.y1 * leef::sourceSide + updated.x1,
        leef::sourceSide * int(sizeof(uint16_t)), updated.x1, updated.y1,
        updated.x2 - updated.x1, updated.y2 - updated.y1, ESP_GSP_CANVAS_PIXEL_RGB565,
    };
    ui.canvasCallback(&surface, ui.canvasContext);
    for (int y = updated.y1 & ~1; y < updated.y2; y += 2) {
        for (int x = updated.x1 & ~1; x < updated.x2; x += 2) {
            ui.canvasScaled[half(y) * leef::screenSide + half(x)] = ui.canvasNative[y * leef::sourceSide + x];
        }
    }
    ui.canvasDirty = {};
}

void drawFile(LeefScreen &ui, int bind)
{
    const Layer &layer = ui.layers[GSP_LEEF_OBJ_KEY_FILE_A + bind];
    if (!layer.visible) return;
    if (bind == GSP_LEEF_BIND_FILE_A && ui.canvasCallback) {
        scaleCanvas(ui);
        ui.screen.pushImage(half(layer.x), half(layer.y), leef::screenSide, leef::screenSide,
                            reinterpret_cast<const lgfx::rgb565_t *>(ui.canvasScaled));
    } else if (ui.frameReady[bind]) {
        ui.frames[bind].pushSprite(&ui.screen, half(layer.x), half(layer.y));
    }
}

void drawMenu(LeefScreen &ui, uint32_t now)
{
    auto &screen = ui.screen;
    const auto &item = menuItems[ui.menuIndex];
    const float slide = 1.0f - std::min(1.0f, float(now - ui.menuMovedAt) / 220.0f);
    const int x = leef::screenSide / 2 + int(ui.menuDirection * 46 * slide * slide);
    screen.setTextDatum(lgfx::textdatum_t::middle_center);
    screen.setFont(&lgfx::fonts::efontCN_16);
    screen.setTextColor(0xbcaad6u);
    screen.drawString("工作台", leef::screenSide / 2, 31);
    screen.fillRoundRect(x - 84, 62, 168, 99, 17, 0x24193au);
    screen.drawRoundRect(x - 84, 62, 168, 99, 17, 0x523974u);
    screen.setTextColor(0xf4e8ffu);
    screen.drawString(item.label, x, 111);
    for (size_t i = 0; i < std::size(menuItems); ++i) {
        const int dot = leef::screenSide / 2 + (int(i) - int(std::size(menuItems) / 2)) * 12;
        screen.fillCircle(dot, 176, i == ui.menuIndex ? 3 : 2, i == ui.menuIndex ? 0xd6b5ffu : 0x57416du);
    }
}

void drawCamera(LeefScreen &ui, uint32_t now)
{
    constexpr int left = 8, top = 36, width = 224, height = 168;
    ui.screen.drawJpg(ui.photo, ui.photoLength, left, top, width, height, 0, 0, 0.7f);
    const uint32_t age = now - ui.photoTakenAt;
    if (age < 240) {
        ui.screen.drawRoundRect(left, top, width, height, 7, 0x9f7cdbu);
        ui.screen.drawFastHLine(left + 1, top + 1 + int(age * (height - 3) / 240), width - 2, 0xd3b1ffu);
    }
}

void drawVoiceMotion(LeefScreen &ui, int center, int y, uint32_t now)
{
    auto &screen = ui.screen;
    const uint32_t elapsed = now - ui.voiceChangedAt;
    if (ui.voice == leef::VoiceState::Recognizing) {
        int travel = int(elapsed / 14) % 72;
        if (travel > 36) travel = 72 - travel;
        screen.drawFastHLine(center - 24, y, 48, 0x302544u);
        screen.fillRoundRect(center - 24 + travel, y - 2, 12, 4, 2, 0x92bceeu);
    } else if (ui.voice == leef::VoiceState::Thinking) {
        constexpr int dots = 5;
        const int lit = int(elapsed / 125) % dots;
        for (int i = 0; i < dots; ++i) {
            screen.fillCircle(center + (i - 2) * 12, y, i == lit ? 3 : 2, i == lit ? 0xd4b4ffu : 0x5c4380u);
        }
    } else {
        const bool speaking = ui.voice == leef::VoiceState::Playing;
        const float phase = float(elapsed % 720) / 720.0f;
        const int count = speaking ? 5 : 7;
        const int amplitude = 4 + ui.voiceLevel / (speaking ? 13 : 15);
        for (int i = 0; i < count; ++i) {
            const float pulse = wave(phase + float(i) * (speaking ? 0.16f : 0.08f));
            const int h = 3 + int(std::abs(pulse) * amplitude);
            const int x = center + (i - count / 2) * (speaking ? 7 : 8);
            screen.fillRoundRect(x - 2, y - h / 2, 4, h, 2, speaking ? 0xc79af5u : 0x8cbceeu);
        }
    }
}

struct SpeechText {
    char rows[speechRows][128]{};
    int count = 0, width = 0;
};

SpeechText wrapSpeech(M5Canvas &screen, const char *text, int width, int maxRows)
{
    SpeechText layout;
    while (*text && layout.count < maxRows) {
        auto &line = layout.rows[layout.count++];
        size_t length = 0;
        while (*text && length + 7 < sizeof(line)) {
            const char *next = text + 1;
            while ((static_cast<unsigned char>(*next) & 0xc0u) == 0x80u) ++next;
            const auto span = size_t(next - text);
            if (span > 4) break;
            std::memcpy(line + length, text, span);
            line[length + span] = '\0';
            const int extra = layout.count == maxRows && *next ? screen.textWidth("…") : 0;
            if (screen.textWidth(line) + extra > width && length) {
                line[length] = '\0';
                break;
            }
            length += span;
            text = next;
        }
        if (layout.count == maxRows && *text) std::memcpy(line + length, "…", sizeof("…"));
        layout.width = std::max(layout.width, screen.textWidth(line));
    }
    return layout;
}

void drawSpeechText(M5Canvas &screen, const SpeechText &layout, int x, int y)
{
    screen.setTextDatum(lgfx::textdatum_t::middle_left);
    screen.setTextColor(0xf7ebffu);
    for (int i = 0; i < layout.count; ++i) {
        screen.drawString(layout.rows[i], x, y + i * speechLineHeight);
    }
}

void drawReplyBubble(M5Canvas &screen, const char *reply)
{
    // Match the on-screen LEEF bubble in web/assets/screen-speech/bubble.js.
    constexpr int top = 133, padX = 10, padY = 6, radius = 11, maxWidth = 198;
    constexpr lgfx::rgb888_t stops[] = {{0x40, 0x36, 0xff}, {0x60, 0x40, 0xe1}, {0x81, 0x45, 0xd4}};
    screen.setFont(&lgfx::fonts::efontCN_12);
    const auto layout = wrapSpeech(screen, reply, maxWidth - 2 * padX, speechRows);
    const int width = std::max(56, layout.width + 2 * padX);
    const int height = layout.count * speechLineHeight + 2 * padY;
    const int left = screenCenter - width / 2;
    const auto gradient = screen.createGradient(stops);
    screen.fillRoundRect(left - 2, top + 2, width + 4, height + 3, radius + 2, 0x160d36u);
    for (int row = 0; row < height; ++row) {
        const int corner = std::max(0, radius - std::min(row, height - 1 - row));
        const int inset = radius - int(std::sqrt(float(radius * radius - corner * corner)));
        screen.drawGradientHLine(left + inset, top + row, width - 2 * inset - 1, gradient);
    }
    screen.drawRoundRect(left, top, width, height, radius, 0xa786f4u);
    screen.fillTriangle(screenCenter - 5, top + 1, screenCenter, top - 5,
                        screenCenter + 5, top + 1, 0x6040e1u);
    drawSpeechText(screen, layout, left + padX, top + padY + speechLineHeight / 2);
}

void drawDialogue(LeefScreen &ui, uint32_t now)
{
    using leef::VoiceState;
    auto &screen = ui.screen;
    if (ui.voice == VoiceState::Recognizing || ui.voice == VoiceState::Thinking) {
        screen.fillRoundRect(0, 116, leef::screenSide, 124, 19, 0x9290ffu);
        screen.fillRoundRect(13, 132, leef::screenSide - 26, 61, 10, 0x202032u);
        if (ui.transcript[0]) {
            screen.setFont(&lgfx::fonts::efontCN_12);
            drawSpeechText(screen, wrapSpeech(screen, ui.transcript, 190, 3), 24, 144);
        }
        drawVoiceMotion(ui, screenCenter, 212, now);
    }
    drawPortrait(ui, now);
    if (ui.answer[0]) {
        drawReplyBubble(screen, ui.answer);
        if (ui.voice == VoiceState::Playing) drawVoiceMotion(ui, screenCenter, 19, now);
    } else if (ui.voice == VoiceState::Listening) {
        drawVoiceMotion(ui, screenCenter, 156, now);
    } else if (ui.voice == VoiceState::Unavailable || ui.voice == VoiceState::Offline) {
        drawReplyBubble(screen, ui.voice == VoiceState::Offline ? "语音服务未连接" : "对话暂未完成");
    }
}

void drawHomeFooter(LeefScreen &ui)
{
    auto &screen = ui.screen;
    const auto &status = ui.layers[GSP_LEEF_OBJ_KEY_STATUS_TEXT];
    const char *caption = std::strcmp(status.text, "我在这里") == 0 ? leef::portraits[ui.portrait].name : status.text;
    switch (ui.voice) {
    case leef::VoiceState::Recording: caption = "正在录音"; break;
    case leef::VoiceState::Listening: caption = "正在听"; break;
    case leef::VoiceState::Recognizing: caption = "正在识别"; break;
    case leef::VoiceState::Thinking: caption = "LEEF 正在想"; break;
    case leef::VoiceState::Playing: caption = "正在播放"; break;
    case leef::VoiceState::Unavailable: caption = "音频不可用"; break;
    case leef::VoiceState::Offline: caption = "语音服务未连接"; break;
    case leef::VoiceState::CameraUnavailable: caption = "相机不可用"; break;
    case leef::VoiceState::Idle: break;
    }
    screen.setTextDatum(lgfx::textdatum_t::middle_center);
    screen.setFont(&lgfx::fonts::efontCN_16);
    screen.setTextColor(0xe1d3fau);
    screen.drawString(caption, leef::screenSide / 2, 196);
    for (uint8_t i = 0; i < leef::portraitCount; ++i) {
        const int x = leef::screenSide / 2 + (2 * int(i) - leef::portraitCount + 1) * 6;
        const bool current = i == ui.portrait;
        screen.fillCircle(x, 219, current ? 3 : 2, current ? 0xc6acffu : 0x473a5bu);
    }
}

void drawLabel(LeefScreen &ui, const Layout &layout, const Layer &layer, int x, int y, int key)
{
    ui.screen.setTextDatum(layout.centered ? lgfx::textdatum_t::top_center : lgfx::textdatum_t::top_left);
    const bool compact = key == GSP_LEEF_OBJ_KEY_TIME_TEXT || key == GSP_LEEF_OBJ_KEY_ORGANIZE_DONE_DETAIL;
    ui.screen.setFont(compact ? &lgfx::fonts::efontCN_12 : &lgfx::fonts::efontCN_16);
    ui.screen.setTextColor(layout.color);
    ui.screen.setClipRect(x, y, half(layout.w), half(layout.h));
    ui.screen.drawString(layer.text, x + (layout.centered ? half(layout.w) / 2 : 0), y);
    ui.screen.clearClipRect();
}

void drawLayout(LeefScreen &ui, bool overlay)
{
    for (size_t i = 0; i < std::size(leefLayout); ++i) {
        const auto &layout = leefLayout[i];
        const auto &layer = ui.layers[i];
        const bool isOverlay = i >= GSP_LEEF_OBJ_KEY_FILE_OVERLAY;
        if (isOverlay != overlay || !layer.visible || i == GSP_LEEF_OBJ_KEY_STATUS_TEXT) continue;
        if (layout.parent == GSP_LEEF_OBJ_KEY_ORB &&
            (layout.kind != Kind::Label || ui.voice != leef::VoiceState::Idle)) continue;
        const Layer *parent = layout.parent < 0 ? nullptr : &ui.layers[layout.parent];
        if (parent && !parent->visible) continue;
        // Leave the original sleep labels beside the larger portrait.
        const int sleepInset = layout.parent == GSP_LEEF_OBJ_KEY_ORB ? 30 : 0;
        const int x = half(layer.x + (parent ? parent->x : 0)) + sleepInset;
        const int y = half(layer.y + (parent ? parent->y : 0));
        switch (layout.kind) {
        case Kind::Rectangle:
            // File artwork already covers the overlay. Keep the base black until a frame arrives.
            if (i != GSP_LEEF_OBJ_KEY_FILE_OVERLAY) {
                ui.screen.fillRoundRect(x, y, half(layout.w), half(layout.h), half(layout.radius), layout.color);
            }
            break;
        case Kind::Label: drawLabel(ui, layout, layer, x, y, int(i)); break;
        case Kind::Image:
        case Kind::Group: break;
        }
    }
}

}

namespace leef {

esp_gsp_handle_t startScreen()
{
    static LeefScreen ui{};
    for (size_t i = 0; i < std::size(leefLayout); ++i) {
        const auto &layout = leefLayout[i];
        ui.layers[i] = {layout.x, layout.y, layout.visible, {}};
        std::snprintf(ui.layers[i].text, sizeof(ui.layers[i].text), "%s", layout.text);
    }
    ui.screen.setColorDepth(16);
    ui.screen.setPsram(true);
    if (!ui.screen.createSprite(screenSide, screenSide)) return nullptr;
    ui.canvasNative = static_cast<uint16_t *>(heap_caps_calloc(sourceSide * sourceSide, sizeof(uint16_t), MALLOC_CAP_SPIRAM));
    ui.canvasScaled = static_cast<uint16_t *>(heap_caps_malloc(screenSide * screenSide * sizeof(uint16_t), MALLOC_CAP_SPIRAM));
    for (auto &frame : ui.frames) {
        frame.setColorDepth(16);
        frame.setPsram(true);
        if (!frame.createSprite(screenSide, screenSide)) return nullptr;
    }
    if (!ui.canvasNative || !ui.canvasScaled || !initPortrait(ui)) return nullptr;
    ui.portraitSelectedAt = millis();
    ui.frameRevision = esp_random();
    M5.Display.fillScreen(0x000000u);
    return &ui;
}

void updateScreen(esp_gsp_handle_t ui, uint32_t now)
{
    for (auto &timer : ui->timers) {
        if (timer.callback && int32_t(now - timer.due) >= 0) {
            timer.due = now + timer.interval;
            timer.callback(ui, timer.context);
        }
    }
    const bool overlay = ui->layers[GSP_LEEF_OBJ_KEY_FILE_OVERLAY].visible;
    const bool fullFrame = ui->dirty;
    const bool dialogue = ui->dialogue;
    const bool portrait = !overlay && !ui->photo && !dialogue && !ui->menu;
    const bool voiceMoving = ui->voice == VoiceState::Listening || ui->voice == VoiceState::Recognizing ||
                             ui->voice == VoiceState::Thinking || ui->voice == VoiceState::Playing;
    const bool animated = portrait || (!overlay && ((ui->photo && now - ui->photoTakenAt <= 280)
        || (dialogue && voiceMoving) || (ui->menu && now - ui->menuMovedAt <= 260)));
    if (!fullFrame && (!animated || now - ui->renderedAt < portraitIntervalMs)) return;
    ui->dirty = false;
    ui->renderedAt = now;
    ui->screen.fillSprite(0x000000u);
    if (overlay) {
        const int front = ui->front == emptyLayer ? 0 : ui->front;
        drawFile(*ui, 1 - front);
        drawFile(*ui, front);
        drawLayout(*ui, true);
    } else if (ui->photo) {
        drawCamera(*ui, now);
    } else if (dialogue) {
        drawDialogue(*ui, now);
    } else if (ui->menu) {
        drawMenu(*ui, now);
    } else {
        drawPortrait(*ui, now);
        drawLayout(*ui, false);
        drawHomeFooter(*ui);
    }
    if (ui->linked && !overlay) ui->screen.fillCircle(screenSide - 10, 12, 2, 0x87cca6u);
    if (portrait && !fullFrame) M5.Display.setClipRect(cardInset, 0, screenSide, portraitBottom);
    ui->screen.pushSprite(cardInset, 0);
    if (portrait && !fullFrame) M5.Display.clearClipRect();
    if (++ui->frameRevision == 0) ++ui->frameRevision;
}

void forwardTouch(esp_gsp_handle_t ui, int x, int y, bool down)
{
    if (ui->pointer) ui->pointer(ui, std::clamp(x - cardInset, 0, screenSide - 1) * 2,
                                std::clamp(y, 0, screenSide - 1) * 2, down, ui->pointerContext);
}

void updateLinkIndicator(esp_gsp_handle_t ui, bool linked)
{
    if (ui->linked == linked) return;
    ui->linked = linked;
    ui->dirty = true;
}

uint8_t portraitIndex(esp_gsp_handle_t ui) { return ui->portrait; }

void selectPortrait(esp_gsp_handle_t ui, uint8_t index, int direction, uint32_t now)
{
    if (index >= portraitCount || index == ui->portrait) return;
    if (!loadPortrait(*ui, index)) {
        loadPortrait(*ui, ui->portrait);
        return;
    }
    ui->portrait = index;
    ui->portraitSelectedAt = now;
    ui->portraitDirection = direction;
    ui->dirty = true;
}

bool menuOpen(esp_gsp_handle_t ui) { return ui->menu; }

void setMenuOpen(esp_gsp_handle_t ui, bool open)
{
    if (ui->menu == open) return;
    ui->menu = open;
    if (open) {
        ui->menuIndex = 0;
        ui->menuMovedAt = millis();
        ui->menuDirection = 0;
    }
    ui->dirty = true;
}

void slideMenu(esp_gsp_handle_t ui, int direction, uint32_t now)
{
    constexpr int count = std::size(menuItems);
    ui->menuIndex = (ui->menuIndex + count + direction) % count;
    ui->menuMovedAt = now;
    ui->menuDirection = direction;
    ui->dirty = true;
}

MenuAction menuAction(esp_gsp_handle_t ui) { return menuItems[ui->menuIndex].action; }

VoiceState voiceState(esp_gsp_handle_t ui) { return ui->voice; }

void setGaze(esp_gsp_handle_t ui, float x, float y)
{
    ui->gazeTargetX = std::clamp(x, -1.0f, 1.0f);
    ui->gazeTargetY = std::clamp(y, -1.0f, 1.0f);
}

void setVoiceState(esp_gsp_handle_t ui, VoiceState state)
{
    if (ui->voice == state) return;
    ui->voice = state;
    ui->voiceChangedAt = millis();
    ui->voiceLevel = 0;
    ui->dirty = true;
}

void setVoiceLevel(esp_gsp_handle_t ui, uint8_t level) { ui->voiceLevel = level; }

bool cameraPreviewOpen(esp_gsp_handle_t ui) { return ui->photo != nullptr; }

void setCameraPreview(esp_gsp_handle_t ui, const uint8_t *data, size_t size)
{
    ui->photo = data;
    ui->photoLength = size;
    ui->photoTakenAt = millis();
    ui->dirty = true;
}

bool dialogueOpen(esp_gsp_handle_t ui) { return ui->dialogue; }
bool hasDialogueReply(esp_gsp_handle_t ui) { return ui->answer[0] != '\0'; }

void setDialogueOpen(esp_gsp_handle_t ui, bool open)
{
    ui->dialogue = open;
    ui->dirty = true;
}

void setDialogueTranscript(esp_gsp_handle_t ui, const char *text)
{
    std::snprintf(ui->transcript, sizeof(ui->transcript), "%s", text);
    ui->dirty = true;
}

void setDialogueReply(esp_gsp_handle_t ui, const char *answer)
{
    std::snprintf(ui->answer, sizeof(ui->answer), "%s", answer);
    ui->dirty = true;
}

bool fileActionAt(esp_gsp_handle_t ui, int x, int y)
{
    if (ui->front == emptyLayer || (ui->front == GSP_LEEF_BIND_FILE_A && ui->canvasCallback)) return false;
    const int page = ui->filePage[ui->front];
    x -= cardInset;
    return fileActionLabel(page) && x >= fileActionInset && x < screenSide - fileActionInset &&
           y >= fileActionTop && y < fileActionTop + fileActionHeight;
}

uint32_t frameRevision(esp_gsp_handle_t ui) { return ui->frameRevision; }

void readFrame(esp_gsp_handle_t ui, void *pixels)
{
    ui->screen.readRect(0, 0, screenSide, screenSide, static_cast<lgfx::rgb565_t *>(pixels));
}

}

esp_gsp_err_t esp_gsp_component_set_position(esp_gsp_handle_t ui, gsp_component_key_t key, int x, int y)
{
    auto &layer = ui->layers[key];
    if (layer.x != x || layer.y != y) ui->dirty = true;
    layer.x = x;
    layer.y = y;
    return ESP_GSP_OK;
}

esp_gsp_err_t esp_gsp_component_set_visible(esp_gsp_handle_t ui, gsp_component_key_t key, bool visible)
{
    if (ui->layers[key].visible != visible) ui->dirty = true;
    ui->layers[key].visible = visible;
    return ESP_GSP_OK;
}

esp_gsp_err_t esp_gsp_component_set_text(esp_gsp_handle_t ui, gsp_component_key_t key, const char *text)
{
    auto &layer = ui->layers[key];
    std::snprintf(layer.text, sizeof(layer.text), "%s", text);
    ui->dirty = true;
    return ESP_GSP_OK;
}

esp_gsp_err_t esp_gsp_set_image(esp_gsp_handle_t ui, uint16_t bind, const void *data, size_t size)
{
    if (bind > 1) return ESP_GSP_ERR_INVALID_ARG;
    auto &frame = ui->frames[bind];
    frame.fillSprite(0x000000u);
    if (!frame.drawQoi(static_cast<const uint8_t *>(data), size, 0, 0, 0, 0, 0, 0, 0.5f, 0.5f)) {
        return ESP_GSP_ERR_INVALID_ARG;
    }
    ui->frameReady[bind] = true;
    ui->filePage[bind] = -1;
    ui->front = bind;
    if (bind == GSP_LEEF_BIND_FILE_A) ui->canvasCallback = nullptr;
    ui->dirty = true;
    return ESP_GSP_OK;
}

esp_gsp_err_t leef_set_file_image(esp_gsp_handle_t ui, uint16_t bind, int page, const void *data, size_t size)
{
    const auto result = esp_gsp_set_image(ui, bind, data, size);
    if (result != ESP_GSP_OK) return result;
    ui->filePage[bind] = page;
    auto &frame = ui->frames[bind];
    // Restoration and copy dialogs already cover the inner portion of both arrows.
    const bool hasDialog = page >= 14 && page <= 42;
    const int leftMaskEnd = hasDialog ? 22 : 37;
    const int rightMaskStart = hasDialog ? 219 : 203;
    frame.fillRect(12, 60, leftMaskEnd - 12, 26, 0x000000u);
    frame.fillRect(rightMaskStart, 60, 228 - rightMaskStart, 26, 0x000000u);
    if (page <= 3 || page == 47) {
        // Remove the subtitle about swiping and the chevron from the baked file covers.
        frame.fillRect(119, 168, 99, 16, frame.readPixel(146, 185));
        for (int row = 201; row < 235; ++row) {
            frame.drawFastHLine(96, row, 48, frame.readPixel(146, row));
        }
    }
    if (const char *label = fileActionLabel(page)) {
        frame.fillRoundRect(fileActionInset, fileActionTop, leef::screenSide - 2 * fileActionInset,
                            fileActionHeight, 11, 0x573680u);
        frame.setTextDatum(lgfx::textdatum_t::middle_center);
        frame.setFont(&lgfx::fonts::efontCN_16);
        frame.setTextColor(0xf6eeffu);
        frame.drawString(label, leef::screenSide / 2, fileActionTop + fileActionHeight / 2);
    }
    return result;
}

esp_gsp_err_t esp_gsp_canvas_set_draw_cb(esp_gsp_handle_t ui, uint16_t bind, gsp_canvas_fn callback, void *ctx)
{
    if (bind != GSP_LEEF_BIND_FILE_A) return ESP_GSP_ERR_INVALID_ARG;
    ui->canvasCallback = callback;
    ui->canvasContext = ctx;
    ui->front = bind;
    return esp_gsp_canvas_invalidate(ui, bind);
}

esp_gsp_err_t esp_gsp_canvas_invalidate(esp_gsp_handle_t ui, uint16_t bind)
{
    return esp_gsp_canvas_invalidate_dirty(ui, bind, fullSurface);
}

esp_gsp_err_t esp_gsp_canvas_invalidate_dirty(esp_gsp_handle_t ui, uint16_t bind, gsp_rect_t region)
{
    if (bind != GSP_LEEF_BIND_FILE_A) return ESP_GSP_ERR_INVALID_ARG;
    if (ui->canvasDirty.x2 > ui->canvasDirty.x1) {
        auto &dirty = ui->canvasDirty;
        dirty = {std::min(dirty.x1, region.x1), std::min(dirty.y1, region.y1),
                 std::max(dirty.x2, region.x2), std::max(dirty.y2, region.y2)};
    } else {
        ui->canvasDirty = region;
    }
    ui->dirty = true;
    return ESP_GSP_OK;
}

esp_gsp_err_t esp_gsp_canvas_stop(esp_gsp_handle_t ui, uint16_t bind)
{
    if (bind != GSP_LEEF_BIND_FILE_A) return ESP_GSP_ERR_INVALID_ARG;
    ui->canvasCallback = nullptr;
    ui->dirty = true;
    return ESP_GSP_OK;
}

esp_gsp_err_t esp_gsp_set_pointer_observer(esp_gsp_handle_t ui, gsp_pointer_fn callback, void *ctx)
{
    ui->pointer = callback;
    ui->pointerContext = ctx;
    return ESP_GSP_OK;
}

void *esp_gsp_timer_create(esp_gsp_handle_t ui, unsigned interval, gsp_timer_fn callback, void *ctx)
{
    for (auto &timer : ui->timers) {
        if (!timer.callback) {
            timer = {interval, millis() + interval, callback, ctx};
            return &timer;
        }
    }
    return nullptr;
}

esp_gsp_err_t esp_gsp_timer_delete(esp_gsp_handle_t, void *timer)
{
    if (!timer) return ESP_GSP_ERR_INVALID_ARG;
    *static_cast<Timer *>(timer) = {};
    return ESP_GSP_OK;
}
