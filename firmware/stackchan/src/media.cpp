#include "media.h"
#include "camera.h"

#include <Arduino.h>
#include <M5Unified.h>
#include <esp_heap_caps.h>
#include <esp_system.h>
#include <algorithm>
#include <cstdio>
#include <cstdlib>
#include <cstring>

namespace leef::media {
namespace {

constexpr size_t chunkSamples = sampleRate / 8;
constexpr size_t maxSamples = sampleRate * 6;
constexpr size_t maxReplyBytes = sampleRate * sizeof(int16_t) * 15;
constexpr size_t maxPhotoBytes = 96 * 1024;
constexpr size_t maxTransfer = 4096;
constexpr uint32_t transferTimeout = 3000;

struct Capture {
    const uint8_t *data = nullptr;
    size_t length = 0;
    uint32_t id = 0;
    char kind = 0;
};

enum class RecordMode { None, SelfCheck, Dialogue };
enum class Upload { Audio, ReplyText, Transcript };

esp_gsp_handle_t ui;
Capture photo, audio;
uint32_t nextId, waitingFor, questionPhoto;
uint8_t *jpeg;
int16_t *recording, *reply;
RecordMode recordMode;
VoiceState status;
uint32_t statusUntil, recordUntil;
size_t queued, metered, recordingLimit, playingCount;
const int16_t *playingSamples;
uint32_t playbackAt, playbackMeteredAt;
bool stopRequested;
size_t replySize, replyWritten, inboundRemaining, cachedSamples;
size_t questionLength, answerLength, textWritten;
Upload upload;
char questionText[maxQuestionBytes + 1], answerText[maxAnswerBytes + 1];
uint32_t uploadUntil, replyFor;

bool reached(uint32_t now, uint32_t deadline)
{
    return int32_t(now - deadline) >= 0;
}

void show(VoiceState next, uint32_t until = 0)
{
    status = next;
    statusUntil = until;
    setVoiceState(ui, next);
}

bool awaitingReply()
{
    return status == VoiceState::Recognizing || status == VoiceState::Thinking;
}

uint8_t soundLevel(const int16_t *pcm, size_t count)
{
    int peak = 0;
    for (size_t i = 0; i < count; i += 8) peak = std::max(peak, std::abs(int(pcm[i])));
    return uint8_t(std::min(255, peak / 80));
}

void clearUpload()
{
    replySize = replyWritten = inboundRemaining = 0;
    questionLength = answerLength = textWritten = 0;
    upload = Upload::Audio;
    replyFor = 0;
}

void publish(char kind, const uint8_t *data, size_t length)
{
    if (++nextId == 0) ++nextId;
    (kind == 'J' ? photo : audio) = {data, length, nextId, kind};
}

bool queueRecording(size_t pending, size_t target, uint32_t now)
{
    // Keep one buffer queued ahead so the I²S samples stay continuous.
    for (; pending < 2 && queued < target; ++pending) {
        if (!M5.Mic.record(recording + queued, chunkSamples, sampleRate)) return false;
        queued += chunkSamples;
        recordUntil = now + 800;
    }
    return true;
}

bool play(const int16_t *samples, size_t count, uint32_t now)
{
    if (!M5.Speaker.begin() || !M5.Speaker.playRaw(samples, count, sampleRate, false, 1, 0, true)) {
        show(VoiceState::Unavailable, dialogueOpen(ui) ? 0 : now + 1800);
        return false;
    }
    playingSamples = samples;
    playingCount = count;
    playbackAt = playbackMeteredAt = now;
    show(VoiceState::Playing, now + uint32_t(count * 1000 / sampleRate) + 250);
    return true;
}

void concludeRecording(size_t recorded, uint32_t now)
{
    M5.Mic.end();
    M5.Speaker.begin();
    const auto mode = recordMode;
    recordMode = RecordMode::None;
    if (!recorded) {
        show(VoiceState::Unavailable, mode == RecordMode::Dialogue ? 0 : now + 1800);
    } else if (mode == RecordMode::SelfCheck) {
        play(recording, recorded, now);
    } else {
        publish('A', reinterpret_cast<const uint8_t *>(recording), recorded * sizeof(*recording));
        waitingFor = audio.id;
        show(VoiceState::Recognizing, now + 90000);
    }
}

void sendLine(const char *verb, unsigned long number)
{
    char line[48];
    std::snprintf(line, sizeof(line), "LEEFM %s %lu", verb, number);
    Serial.println(line);
}

bool matchTwo(const char *text, unsigned long &first, unsigned long &second)
{
    int end = 0;
    return std::sscanf(text, "%lu %lu%n", &first, &second, &end) == 2 && text[end] == '\0';
}

bool matchThree(const char *text, unsigned long &first, unsigned long &second, unsigned long &third)
{
    int end = 0;
    return std::sscanf(text, "%lu %lu %lu%n", &first, &second, &third, &end) == 3 && text[end] == '\0';
}

}

void begin(esp_gsp_handle_t screen)
{
    ui = screen;
    nextId = esp_random();
}

bool audioBusy()
{
    return recordMode != RecordMode::None || awaitingReply() ||
           status == VoiceState::Playing || replySize;
}

void takePhoto()
{
    if (audioBusy()) return;
    uint8_t *captured = nullptr;
    size_t length = 0;
    if (!captureJpeg(&captured, &length) || !captured || length < 4 || length > maxPhotoBytes) {
        free(captured);
        setCameraPreview(ui, nullptr, 0);
        show(VoiceState::CameraUnavailable, millis() + 1800);
        return;
    }
    setCameraPreview(ui, nullptr, 0);
    free(jpeg);
    jpeg = captured;
    publish('J', jpeg, length);
    setCameraPreview(ui, jpeg, length);
}

void startRecording(bool dialogue, uint32_t now, bool withPhoto)
{
    if (audioBusy()) return;
    questionPhoto = dialogue && withPhoto ? photo.id : 0;
    if (dialogue) {
        setCameraPreview(ui, nullptr, 0);
        setDialogueTranscript(ui, "");
        setDialogueReply(ui, "");
        setDialogueOpen(ui, true);
    }
    if (!recording) {
        recording = static_cast<int16_t *>(heap_caps_malloc(maxSamples * sizeof(*recording), MALLOC_CAP_SPIRAM));
    }
    if (!recording) {
        show(VoiceState::Unavailable, dialogue ? 0 : now + 1800);
        return;
    }
    audio = {};
    M5.Speaker.end();
    queued = metered = 0;
    recordingLimit = dialogue ? maxSamples : 2 * sampleRate;
    stopRequested = false;
    recordMode = dialogue ? RecordMode::Dialogue : RecordMode::SelfCheck;
    if (!M5.Mic.begin() || !queueRecording(0, recordingLimit, now)) {
        concludeRecording(0, now);
        return;
    }
    show(dialogue ? VoiceState::Listening : VoiceState::Recording);
}

void dialogueTap(uint32_t now)
{
    if (recordMode == RecordMode::Dialogue) {
        stopRequested = true;
    } else if (!hasDialogueReply(ui)) {
        startRecording(true, now, questionPhoto != 0);
    }
}

void closeDialogue()
{
    setDialogueOpen(ui, false);
    if (recordMode == RecordMode::Dialogue) {
        M5.Mic.end();
        M5.Speaker.begin();
        recordMode = RecordMode::None;
    }
    waitingFor = 0;
    audio = {};
    if (status != VoiceState::Playing) {
        show(VoiceState::Idle);
    }
}

void replayReply(uint32_t now)
{
    if (!audioBusy() && cachedSamples) play(reply, cachedSamples, now);
}

void update(uint32_t now)
{
    if ((replySize || inboundRemaining) && reached(now, uploadUntil)) clearUpload();
    if (recordMode != RecordMode::None) {
        const auto pending = M5.Mic.isRecording();
        const size_t recorded = queued - pending * chunkSamples;
        if (recorded > metered) {
            setVoiceLevel(ui, soundLevel(recording + recorded - chunkSamples, chunkSamples));
            metered = recorded;
        }
        const auto target = stopRequested ? std::max(queued, 3 * chunkSamples) : recordingLimit;
        if (recorded >= target) {
            concludeRecording(recorded, now);
        } else if (reached(now, recordUntil) || !queueRecording(pending, target, now)) {
            concludeRecording(0, now);
        }
        return;
    }
    if (status == VoiceState::Playing && now - playbackMeteredAt >= 40) {
        playbackMeteredAt = now;
        const size_t position = std::min(playingCount, size_t(now - playbackAt) * sampleRate / 1000);
        setVoiceLevel(ui, soundLevel(playingSamples + position, std::min<size_t>(640, playingCount - position)));
    }
    if (statusUntil && reached(now, statusUntil)) {
        if (status == VoiceState::Playing && M5.Speaker.isPlaying(0)) return;
        waitingFor = 0;
        show(awaitingReply() ? VoiceState::Offline : VoiceState::Idle);
    }
}

bool receive(uint8_t byte, uint32_t now)
{
    if (!inboundRemaining) return false;
    if (upload != Upload::Audio) {
        if (textWritten < questionLength) questionText[textWritten] = char(byte);
        else answerText[textWritten - questionLength] = char(byte);
        ++textWritten;
    } else {
        reinterpret_cast<uint8_t *>(reply)[replyWritten++] = byte;
    }
    uploadUntil = now + transferTimeout;
    if (!--inboundRemaining) {
        if (upload == Upload::Transcript) {
            if (waitingFor && awaitingReply()) {
                setDialogueTranscript(ui, questionText);
                show(VoiceState::Thinking, statusUntil);
            }
            questionLength = textWritten = 0;
        }
        upload = Upload::Audio;
        Serial.println("LEEFM OK");
    }
    return true;
}

bool command(const char *line, uint32_t now)
{
    if (std::strncmp(line, "LEEFM ", 6) != 0) return false;
    const char *body = line + 6;
    unsigned long a = 0, b = 0, c = 0;
    if (std::strcmp(body, "INFO J") == 0 || std::strcmp(body, "INFO A") == 0) {
        const auto &capture = body[5] == 'J' ? photo : audio;
        if (!capture.kind || (capture.kind == 'A' && capture.id != waitingFor)) Serial.println("LEEFM EMPTY");
        else {
            char value[60];
            const auto id = static_cast<unsigned long>(capture.id);
            const auto length = static_cast<unsigned long>(capture.length);
            if (capture.kind == 'A' && questionPhoto) {
                std::snprintf(value, sizeof(value), "LEEFM INFO %lu A %lu %lu", id, length,
                              static_cast<unsigned long>(questionPhoto));
            } else {
                std::snprintf(value, sizeof(value), "LEEFM INFO %lu %c %lu", id, capture.kind, length);
            }
            Serial.println(value);
        }
    } else if (std::strncmp(body, "GET ", 4) == 0 && matchThree(body + 4, a, b, c)) {
        const auto &capture = a == photo.id ? photo : audio;
        if (!capture.kind || a != capture.id || b >= capture.length || !c || c > maxTransfer) {
            Serial.println("LEEFM ERR");
        } else {
            const size_t count = std::min<size_t>(c, capture.length - b);
            sendLine("DATA", count);
            Serial.write(capture.data + b, count);
        }
    } else if (std::strncmp(body, "PUT ", 4) == 0 && matchTwo(body + 4, a, b) &&
               a == waitingFor && b && b <= maxReplyBytes && b % 2 == 0 &&
               recordMode == RecordMode::None && status != VoiceState::Playing && !replySize) {
        if (!reply) reply = static_cast<int16_t *>(heap_caps_malloc(maxReplyBytes, MALLOC_CAP_SPIRAM));
        if (!reply) {
            Serial.println("LEEFM ERR");
        } else {
            cachedSamples = 0;
            replySize = b;
            replyFor = a;
            uploadUntil = now + transferTimeout;
            Serial.println("LEEFM OK");
        }
    } else if (std::strncmp(body, "TEXT ", 5) == 0 && matchThree(body + 5, a, b, c) &&
               replySize && !replyWritten && !inboundRemaining && !textWritten &&
               a <= maxQuestionBytes && b && b <= maxAnswerBytes && c <= 1) {
        questionLength = a;
        answerLength = b;
        questionText[a] = answerText[b] = '\0';
        upload = Upload::ReplyText;
        inboundRemaining = a + b;
        uploadUntil = now + transferTimeout;
        Serial.println("LEEFM READY");
    } else if (std::strncmp(body, "CHUNK ", 6) == 0 && matchTwo(body + 6, a, b) &&
               replySize && !inboundRemaining && a == replyWritten && b && b <= maxTransfer &&
               b <= replySize - replyWritten) {
        inboundRemaining = b;
        uploadUntil = now + transferTimeout;
        Serial.println("LEEFM READY");
    } else if (std::strcmp(body, "PLAY") == 0 && replySize && replyWritten == replySize) {
        const size_t count = replySize / sizeof(*reply);
        const bool current = replyFor == waitingFor;
        bool played = false;
        if (current) {
            waitingFor = 0;
            played = play(reply, count, now);
            if (played) cachedSamples = count;
            if (dialogueOpen(ui) && answerLength && textWritten == questionLength + answerLength) {
                setDialogueReply(ui, answerText);
            }
        }
        clearUpload();
        Serial.println(played ? "LEEFM OK" : "LEEFM ERR");
    } else if (std::strncmp(body, "THINK ", 6) == 0 && matchTwo(body + 6, a, b) &&
               a && a == waitingFor && awaitingReply() && !replySize && !inboundRemaining &&
               b <= maxQuestionBytes) {
        if (b) {
            upload = Upload::Transcript;
            questionLength = inboundRemaining = b;
            questionText[b] = '\0';
            textWritten = 0;
            uploadUntil = now + transferTimeout;
            Serial.println("LEEFM READY");
        } else {
            show(VoiceState::Thinking, statusUntil);
            Serial.println("LEEFM OK");
        }
    } else if (std::strncmp(body, "FAIL ", 5) == 0 && matchTwo(body + 5, a, b) && a && a == waitingFor) {
        clearUpload();
        waitingFor = 0;
        show(b == 1 ? VoiceState::Offline : VoiceState::Unavailable);
        Serial.println("LEEFM OK");
    } else {
        Serial.println("LEEFM ERR");
    }
    return true;
}

}
