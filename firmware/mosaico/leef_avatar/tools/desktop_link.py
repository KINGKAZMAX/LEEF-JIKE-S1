"""Relay LEEF view state and mechanical keys through a managed Iris client."""

import argparse
import base64
import json
import re
import struct
import sys
from pathlib import Path
from types import SimpleNamespace

from mosaico_cli.errors import MosaicoError
from mosaico_cli.gateway import ensure_gateway
from mosaico_cli.runtime import RunContext
from mosaico_cli.session_runtime import CURRENT_SCOPE, SessionScope, request
from mosaico_cli.workspace import load_workspace


PROJECT = Path(__file__).resolve().parent.parent
PACKET = struct.Struct("<BBBBIIBBB")
REPLY = struct.Struct("<BBBBI")


def exchange(url, device, line):
    try:
        payload = bytes.fromhex(line.strip())
        version, scene, page, rules, session, _, _, _, _ = PACKET.unpack(payload)
        if version != 1 or scene > 3 or page > 48 or rules > 7 or not session:
            raise ValueError("unsupported view")
    except (ValueError, struct.error):
        return {"status": "invalid"}

    result = request(
        url, f"/v2/devices/{device}/rpc/raw",
        {"service_id": 0x4C45, "method_id": 10, "payload_hex": payload.hex(),
         "deadline_ms": 600},
        timeout=2,
    )
    reply = base64.b64decode(result["payload_base64"], validate=True)
    version, scene, page, rules, sequence = REPLY.unpack_from(reply)
    keys = list(reply[REPLY.size:])
    if version != 1 or len(keys) > 8 or any(key not in range(4, 8) for key in keys):
        return {"status": "incompatible"}
    return {"status": "connected", "view": [scene, page, rules],
            "sequence": sequence, "keys": keys}


def run(tool_root, argv):
    parser = argparse.ArgumentParser(prog="mosaico.py leef-screen-link")
    parser.add_argument("device_id", nargs="?")
    options = parser.parse_args(argv)
    if options.device_id is not None and not re.fullmatch(r"[0-9a-f]{32}", options.device_id):
        parser.error("Expected the registered LEEF Device ID.")
    workspace = load_workspace(tool_root)
    context = RunContext(workspace, "leef-screen-link", json_output=True)

    scope = SessionScope()
    scope.arguments = SimpleNamespace(
        project=PROJECT, device_id=options.device_id, command="rpc",
        public_command="LEEF desktop screen link",
    )
    token = CURRENT_SCOPE.set(scope)
    url = None
    failures = 0
    try:
        for line in sys.stdin:
            try:
                if url is None:
                    gateway = ensure_gateway(context, profile=None)
                    url = gateway.connection_args[1]
                state = exchange(url, scope.arguments.device_id, line)
                failures = 0
            except (MosaicoError, OSError, KeyError, ValueError, struct.error) as error:
                failures += 1
                if failures == 1:
                    context.note(str(error))
                if failures >= 3:
                    # The next browser poll can re-admit the same board after unplug/reboot.
                    scope.close()
                    scope.sessions.clear()
                    scope.admitted.clear()
                    url = None
                    failures = 0
                state = {"status": "waiting"}
            print(json.dumps(state, separators=(",", ":")), flush=True)
    finally:
        scope.close()
        CURRENT_SCOPE.reset(token)
    return 0
