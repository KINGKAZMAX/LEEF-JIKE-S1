idf_component_register(SRCS "app_qwen.c"
    INCLUDE_DIRS "include"
    EMBED_FILES "question.pcm"
    EMBED_TXTFILES "qwen_root.pem"
    REQUIRES app_hello app_sound espressif__esp_websocket_client esp-tls mbedtls espressif__cjson nvs_flash esp_wifi esp_netif)
