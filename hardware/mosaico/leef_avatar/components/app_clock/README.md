# app_clock: board time

Reads Wi-Fi credentials from the existing `sysmeta/shared` NVS namespace used
by Vibe Mode. It never logs credentials and does not change them. Once Wi-Fi
obtains an IP address, ESP-IDF SNTP synchronizes the system clock from
`pool.ntp.org`. The UI reads local time in China Standard Time (`CST-8`) and
shows `--:--` until a valid time is available.

Call `app_clock_start()` once after NVS initialization. It owns the Wi-Fi
station, its event handlers and SNTP session until reboot. Missing credentials
return `ESP_ERR_NOT_FOUND` without changing the display or voice functions.
