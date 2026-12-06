# app_voice: onboard wake word

Starts the ESP-Mosaico ES8311 microphone at 16 kHz, mono, 16-bit and feeds the
bundled ESP-SR WakeNet model. A successful detection posts `LEEF_EVENT_WAKE` to
the application controller, which owns the avatar animation.

Call `app_voice_start(controller)` once after the controller has started. The
caller owns `controller` until reboot. This component owns the microphone,
ESP-SR model and AFE, plus one feed task and one detection task. Both tasks run
until reboot; there is no stop API. A missing or invalid model returns
`ESP_ERR_NOT_FOUND` so the UI can continue running without voice.

The bundled preset currently recognizes “Hi, 乐鑫”. “Hey Leaf” needs a separately
trained wake model before it can replace this preset. The model is stored in
the `model` data partition and must be included in system updates.
