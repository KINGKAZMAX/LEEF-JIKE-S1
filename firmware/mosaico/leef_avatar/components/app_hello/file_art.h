#pragma once
#include <stddef.h>
typedef struct {const void *data;size_t size,raw_size;} file_art_t;
#define FILE_ART_COUNT 49
extern const file_art_t file_art[FILE_ART_COUNT];
