# app_hello: LEEF orb controller

This component owns the orb's autonomous movement, eye gaze, blinking,
automatic sleep and responses to wake, save and find events. The same C
controller runs in the native simulator and on the device. It depends only
on the public ESP-GSP API and the generated scene bindings; it does not
control the microphone, display driver or ESP-Iris RPC.

Call `app_hello_create(ui, &controller)` once after GSP starts. The controller
borrows `ui` and owns a 50 ms GSP timer. Call `app_hello_post_event()` from
other tasks to queue an event atomically; the GSP timer consumes it on the UI
thread. The single pending slot keeps the latest event. `app_hello_trigger()`
is for calls already on the UI thread. The controller and UI live until reboot
on the device. For Host teardown, stop polling, destroy the controller, then
close the UI. None of these calls are ISR-safe.

The scene has no touch controls or pointer tracking. Its bounds keep the orb
on the 480×480 screen while leaving space for one line of status text. CMake
embeds the generated GSP bundle in the application image for code-only updates.
