"""LEEF voice turn backed by the MOSS platform (api.mosi.cn, OpenAI-compatible)."""

import base64
from array import array
from io import BytesIO
import json
import os
from pathlib import Path
import uuid
import wave
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

from media_assistant import MAX_REPLY, SAMPLE_RATE, MediaError, wav_bytes

BASE = "https://api.mosi.cn/v1"
KEY_FILE = Path.home() / ".config/leef/moss.env"
ASR_MODEL = "moss-transcribe-diarize-flash-2026-09-02"
CHAT_MODEL = "nex-n2.6"
TTS_MODEL = "moss-tts-1.5-flash"
SYSTEM = ("你是 LEEF，一个住在 M5Stack StackChan 桌面机器人里的小助手。"
          "用口语化的简体中文回答，语气亲切，最多两句话、不超过 60 个字，不用列表、表情或 Markdown。")


def load_key():
    key = os.environ.get("MOSS_API_KEY", "").strip()
    if not key and KEY_FILE.is_file():
        for line in KEY_FILE.read_text().splitlines():
            if line.startswith("MOSS_API_KEY="):
                key = line.split("=", 1)[1].strip()
    return key or None


def to_device_pcm(data):
    """Any PCM WAV -> 16 kHz mono 16-bit, capped to the device's reply buffer."""
    with wave.open(BytesIO(data)) as clip:
        rate, channels, width = clip.getframerate(), clip.getnchannels(), clip.getsampwidth()
        frames = clip.readframes(clip.getnframes())
    if width != 2:
        raise MediaError("MOSS 返回的音频位深不受支持。")
    samples = array("h", frames)
    if channels > 1:
        samples = array("h", (sum(samples[i:i + channels]) // channels
                              for i in range(0, len(samples) - channels + 1, channels)))
    if rate != SAMPLE_RATE:
        step = rate / SAMPLE_RATE
        count = int(len(samples) / step)
        samples = array("h", (samples[int(i * step)] for i in range(count)))
    pcm = samples.tobytes()
    return pcm[:MAX_REPLY - MAX_REPLY % 2]


class MossAgent:
    label = "MOSS · 语音转写 + nex 对话 + MOSS-TTS"

    def __init__(self, key, voice=None):
        self.key = key
        self.voice = voice
        self.history = []

    def _post(self, path, body, content_type, timeout=40):
        request = Request(BASE + path, body, {"Authorization": "Bearer " + self.key,
                                              "Content-Type": content_type}, method="POST")
        try:
            with urlopen(request, timeout=timeout) as stream:
                return stream.read()
        except HTTPError as error:
            detail = error.read(400).decode("utf-8", "replace")
            raise MediaError(f"MOSS 接口返回 {error.code}：{detail[:120]}") from None
        except (URLError, OSError):
            raise MediaError("连接 MOSS 接口失败，请检查网络。") from None

    def transcribe(self, pcm):
        boundary = "leef-" + uuid.uuid4().hex
        body = (f'--{boundary}\r\nContent-Disposition: form-data; name="model"\r\n\r\n{ASR_MODEL}\r\n'
                f'--{boundary}\r\nContent-Disposition: form-data; name="file"; filename="voice.wav"\r\n'
                'Content-Type: audio/wav\r\n\r\n').encode() + wav_bytes(pcm) + f"\r\n--{boundary}--\r\n".encode()
        result = json.loads(self._post("/audio/transcriptions", body, f"multipart/form-data; boundary={boundary}"))
        return (result.get("text") or "").strip()

    def chat(self, question, photo):
        content = question or "（用户没说清楚）"
        if photo:
            content = [{"type": "image_url",
                        "image_url": {"url": "data:image/jpeg;base64," + base64.b64encode(photo).decode()}},
                       {"type": "text", "text": "这是我刚用摄像头拍的照片。" + content}]
        messages = [{"role": "system", "content": SYSTEM}, *self.history[-6:], {"role": "user", "content": content}]
        body = json.dumps({"model": CHAT_MODEL, "messages": messages, "max_tokens": 600}, ensure_ascii=False)
        result = json.loads(self._post("/chat/completions", body.encode(), "application/json", timeout=60))
        answer = (result["choices"][0]["message"].get("content") or "").strip() or "我没想好怎么回答。"
        self.history += [{"role": "user", "content": question}, {"role": "assistant", "content": answer}]
        return answer

    def speak(self, text):
        body = {"model": TTS_MODEL, "input": text[:200], "response_format": "wav"}
        if self.voice:
            body["voice"] = self.voice
        return to_device_pcm(self._post("/audio/speech", json.dumps(body, ensure_ascii=False).encode(),
                                        "application/json", timeout=60))

    def converse(self, pcm, photo, heard, replying):
        text = self.transcribe(pcm)
        if not text and not photo:
            raise MediaError("没有听清，请再说一次。")
        heard(text)
        answer = self.chat(text, photo)
        replying(answer)
        return text, answer, self.speak(answer)


def provider_from_env():
    key = load_key()
    return MossAgent(key, os.environ.get("LEEF_MOSS_VOICE") or None) if key else None
