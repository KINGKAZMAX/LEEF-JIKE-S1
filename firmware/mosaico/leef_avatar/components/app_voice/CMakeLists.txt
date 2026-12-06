idf_component_register(SRCS "app_voice.c"
    INCLUDE_DIRS "include"
    REQUIRES esp-mosaico-bsp espressif__esp-sr app_hello app_sound app_qwen esp_partition)
