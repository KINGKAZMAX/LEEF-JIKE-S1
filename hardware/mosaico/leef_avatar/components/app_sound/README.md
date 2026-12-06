# app_sound: spoken device feedback

Opens the ESP-Mosaico ES8311 speaker at 16 kHz, mono, 16-bit. A single task
plays short, pre-rendered Chinese PCM phrases for wake, saved and found events.
The phrases are generated with the local Windows Huihui voice by
`tools/render_voice.ps1`; this is prototype speech feedback, not open-ended
text-to-speech or an AI conversation engine.

Call `app_sound_start()` once after microphone setup. `app_sound_post()` queues
an event without blocking the caller. The queue and codec stay owned by this
component until reboot. A full queue returns `ESP_ERR_TIMEOUT`.
