idf_component_register(SRCS "app_sound.c"
    INCLUDE_DIRS "include"
    REQUIRES esp-mosaico-bsp
    EMBED_FILES "assets/wake.pcm" "assets/saved.pcm" "assets/found.pcm")
