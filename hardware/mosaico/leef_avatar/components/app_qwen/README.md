# app_qwen

This component owns one direct Qwen Realtime WebSocket session per submitted
16 kHz mono PCM16 recording. It depends on app_hello for captions, app_sound
for 24 kHz audio playback, and ESP-IDF networking/TLS. The worker serializes
jobs; no application proxy on the PC is used.

Call app_qwen_start after shared NVS and Wi-Fi initialization. It reads api_key
(or the legacy alias apikey) from sysmeta/shared without logging its value.
The configured Beijing workspace endpoint is currently application-specific.
app_qwen_submit_audio takes ownership of the PSRAM buffer only on ESP_OK.
app_qwen_test_question submits the bundled synthetic test question, permitting
network diagnostics without microphone input. RPC service 0x4c45 method 4
invokes this test.

The worker and queues live until reboot. WebSocket callbacks own partial
message assembly and transfer completed messages to the worker queue. Messages
larger than 64 KiB are rejected. Each session is stopped and destroyed before
the next job. The retained GlobalSign R3 trust root came from a system-verified
TLS certificate chain for the configured endpoint; verification remains
required. Diagnostic certificate flags, time and memory never include the API
key or audio content.

The board completed a live synthetic-question test on a phone hotspot, receiving
80 UTF-8 text bytes and 273600 bytes of 24 kHz PCM audio with response.done.
The original Wi-Fi returned an untrusted certificate with a hostname mismatch;
use a network without captive-portal redirection or HTTPS interception.

RPC method 5 persists a supplied key to sysmeta/shared/api_key and returns no
value. Restart to load it. The local mosaico.py RPC --payload-file option passes
file contents through stdin, without putting the value in command arguments;
Gateway records only request length and a hash. Do not commit private key files.
Cloud audio is buffered up to 1536000 bytes in PSRAM before playback, keeping
the network receiver independent of speaker timing.
