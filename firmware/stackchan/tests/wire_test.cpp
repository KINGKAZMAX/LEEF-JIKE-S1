#include "workbench_protocol.h"

#include <cassert>
#include <cstdio>
#include <cstring>

int main()
{
    leef::WireRequest request{};
    assert(leef::parseRequest("LEEF1 000000a4 01021e057856341200000000080303", request));
    assert(request.id == 0xa4 && request.session == 0x12345678 && request.ack == 0);
    assert(request.view.scene == 2 && request.view.page == 30 && request.view.rules == 5);
    assert(request.view.count == 8 && request.view.groups == 3 && request.view.renamed == 3);
    assert(!leef::parseRequest("LEEF1 000000a4 010330017856341200000000000000", request));
    assert(!leef::parseRequest("LEEF1 000000a4 010030000000000000000000000000", request));
    const uint8_t keys[] = {4, 7};
    char response[64];
    const leef_view_t shown{3, 48, 0, 0, 0, 0};
    leef::formatReply(response, sizeof(response), 0xa4, shown, 0x12345678, keys, sizeof(keys));
    assert(std::strcmp(response, "LEEF1 000000a4 01033000785634120407") == 0);
    assert(leef::parseRequest("LEEF1 000000a4 02021e0578563412000000000803030709000000", request));
    assert(request.version == 2 && request.portrait == 7 && request.gestureAck == 9);
    assert(!leef::parseRequest("LEEF1 000000a4 02021e0578563412000000000803030c09000000", request));
    const leef::RemoteGesture touch{leef::GestureKind::Pointer, 12, 24, 52, 86, 650};
    const leef::GestureReply gestureReply{11, 19, &touch, 1};
    leef::formatReply(response, sizeof(response), 0xa4, shown, 0x12345678, keys, sizeof(keys), &gestureReply);
    assert(std::strcmp(response, "LEEF1 000000a4 02033000785634120b02130000000407040c1834568a02") == 0);
    std::puts("LEEF USB request and reply vectors passed");
}
