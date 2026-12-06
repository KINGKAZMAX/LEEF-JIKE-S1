idf_component_register(SRCS "app_hello.c" "file_ui.c" "file_art.c" "organize_ui.c" "organize_data.c"
    INCLUDE_DIRS "include"
    REQUIRES esp-gsp espressif__zlib)
include("${MOSAICO_UTILS_ROOT}/mosaico-tools/cmake/gsp_bundle.cmake")
mosaico_gsp_add_ui_bundle(${COMPONENT_LIB} "ui/main.json")
target_include_directories(${COMPONENT_LIB} PUBLIC
    "${CMAKE_CURRENT_BINARY_DIR}/gsp_gen_bundle")
