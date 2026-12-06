"""Move captures and Agent replies between the StackChan and its USB bridge."""

from io import BytesIO
import sys
import threading
import wave

SAMPLE_RATE = 16000
MAX_REPLY = 15 * SAMPLE_RATE * 2


def wav_bytes(pcm):
    buffer = BytesIO()
    with wave.open(buffer, "wb") as clip:
        clip.setparams((1, 2, SAMPLE_RATE, 0, "NONE", ""))
        clip.writeframes(pcm)
    return buffer.getvalue()


class MediaError(Exception):
    """A message suitable for the local workbench."""


class MediaAssistant:
    def __init__(self, link, provider, *, provider_error="等待接入 StackChan World 的原厂语音会话。"):
        self.link, self.provider = link, provider
        self.lock = threading.Lock()
        self.stop = threading.Event()
        self.photo = None
        self.photo_tag = None
        self.photo_version = 0
        self.seen_audio = None
        self.reply_wav = None
        self.state = {
            "device": False, "photo": None, "audioVersion": 0, "hasAudio": False,
            "provider": provider.label if provider else provider_error,
            "available": provider is not None, "phase": "idle",
            "transcript": "", "reply": "", "attached": False, "error": "",
        }
        self.watcher = threading.Thread(target=self._watch, name="leef-media-watch", daemon=True)
        self.watcher.start()

    def close(self):
        self.stop.set()
        self.watcher.join(timeout=3)

    def view(self):
        with self.lock:
            return dict(self.state)

    def content(self, kind):
        with self.lock:
            return self.photo if kind == "photo" else self.reply_wav

    def _watch(self):
        while not self.stop.is_set():
            interval = 0.35
            try:
                if self._refresh():
                    interval = 0.15
            except (OSError, ValueError):
                with self.lock:
                    self.state["device"] = False
                interval = 1.5
            if self.stop.wait(interval):
                return

    def _refresh(self):
        photo = self.link.media_info("J")
        with self.lock:
            self.state["device"] = True
        if photo != self.photo_tag:
            captured = self.link.media_fetch(photo) if photo else None
            if captured and (not captured.startswith(b"\xff\xd8") or not captured.endswith(b"\xff\xd9")):
                raise ValueError("Invalid JPEG.")
            with self.lock:
                self.photo = captured
                self.photo_tag = photo
                self.photo_version += 1
                self.state["photo"] = self.photo_version if captured else None
        audio = self.link.media_info("A")
        if not audio:
            self.seen_audio = None
            return False
        if audio == self.seen_audio:
            return False
        missing_photo = audio.photo_id and (not photo or audio.photo_id != photo.id)
        if not self.provider or missing_photo:
            self.seen_audio = audio
            self.link.media_fail(audio.id, offline=self.provider is None)
            return True
        with self.lock:
            if self.state["phase"] in {"transcribe", "answer", "speak", "play"}:
                return True
            attached = self.photo if audio.photo_id else None
            self.reply_wav = None
            self.state.update(phase="transcribe", transcript="", reply="", hasAudio=False,
                              attached=attached is not None, error="")
            self.seen_audio = audio
        threading.Thread(target=self._answer, args=(audio, attached), name="leef-media-turn", daemon=True).start()
        return True

    def _answer(self, audio, photo):
        def heard(text):
            with self.lock:
                self.state.update(phase="answer", transcript=text)
            if not self.stop.is_set():
                self.link.media_thinking(audio.id, text)

        def replying(text):
            with self.lock:
                self.state.update(phase="speak", reply=text)

        try:
            text, answer, pcm = self.provider.converse(self.link.media_fetch(audio), photo, heard, replying)
            with self.lock:
                self.reply_wav = wav_bytes(pcm)
                self.state.update(phase="play", transcript=text, reply=answer, hasAudio=True,
                                  audioVersion=self.state["audioVersion"] + 1)
            if not self.stop.is_set():
                self.link.media_play(audio.id, pcm, text, answer, with_photo=bool(photo))
            with self.lock:
                self.state["phase"] = "done"
        except (MediaError, OSError, ValueError) as error:
            print(f"[voice] turn failed: {type(error).__name__}: {error}", file=sys.stderr, flush=True)
            with self.lock:
                self.state.update(phase="error", error=str(error) if isinstance(error, MediaError) else "设备传输未完成。")
            if not self.stop.is_set():
                try:
                    self.link.media_fail(audio.id)
                except (OSError, ValueError):
                    pass
