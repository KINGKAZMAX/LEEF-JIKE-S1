// SPDX-License-Identifier: Apache-2.0
#pragma once

#include "esp_err.h"
#include <stddef.h>
#include <stdint.h>

typedef enum {
    LEEF_SOUND_WAKE,
    LEEF_SOUND_SAVED,
    LEEF_SOUND_FOUND,
} leef_sound_t;

/* Open the board speaker and start the owned playback task. */
esp_err_t app_sound_start(void);

/* Queue a short spoken response without blocking the caller. */
esp_err_t app_sound_post(leef_sound_t sound);

/* Copy and resample one 24 kHz mono PCM16 cloud audio chunk for playback. */
esp_err_t app_sound_play_pcm24(const uint8_t *pcm, size_t bytes);
