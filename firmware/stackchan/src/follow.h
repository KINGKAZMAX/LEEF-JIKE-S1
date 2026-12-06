#pragma once

#include "esp_gsp.h"
#include <cstdint>

namespace leef::follow {

// Face tracking with the K151 camera and head servos, plus head gestures that
// accompany voice turns (look, think, nod) even when tracking is off.
bool active();
void start();
void stop();
// Called from loop(); greet() fires when someone shows up after an absence.
void update(esp_gsp_handle_t screen, uint32_t now, void (*greet)());
// "LEEF1 FOLLOW ..." serial commands (FLIP, STATUS).
bool command(const char *line);

}
