idf_component_register(SRCS "app_vacuum.c" INCLUDE_DIRS "include"
    REQUIRES mosaico_module_interact esp-mosaico-bsp app_hello esp_netif lwip driver)
