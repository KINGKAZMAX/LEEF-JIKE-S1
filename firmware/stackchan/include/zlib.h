#pragma once

#include <esp32s3/rom/miniz.h>

typedef unsigned long uLong;
typedef unsigned long uLongf;
#define Z_OK 0

static inline int uncompress(unsigned char *out, uLongf *out_size,
                             const unsigned char *in, uLong in_size)
{
    const size_t size = tinfl_decompress_mem_to_mem(out, *out_size, in, in_size,
                                                   TINFL_FLAG_PARSE_ZLIB_HEADER);
    if (size == TINFL_DECOMPRESS_MEM_TO_MEM_FAILED) return -1;
    *out_size = size;
    return Z_OK;
}

