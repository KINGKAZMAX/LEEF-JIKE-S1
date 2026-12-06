"""Extract the minimum source and artwork from the checked local LEEF delivery."""

import argparse
import hashlib
import json
from pathlib import Path, PurePosixPath
import re
import shutil
import subprocess
import zipfile


PROJECT = Path(__file__).resolve().parent
ARCHIVE = PROJECT.parents[1] / ".incoming/2026-12-05/LEEF-Windows-x64-20261205.zip"
ARCHIVE_SHA = "7e92046655007a6eb482f23a390b40a921aa04fdb5175889bb5b84a9355391a7"
STOCK_FIRMWARE = PROJECT.parents[2] / "StackChan/firmware/StackChan-UserDemo-V1.6.2.bin"
ORIGINAL = "LEEF/leef-mosaico/projects/leef_avatar/components/"
GENERATED = PROJECT / "src/generated"
WORKBENCH = PROJECT / "workbench"
CONTROLLERS = (
    "app_hello.c", "include/app_hello.h", "file_ui.c", "file_ui.h", "file_flow.h",
    "file_art.c", "file_art.h", "organize_ui.c", "organize_ui.h", "organize_data.c",
    "organize_data.h",
)
# Ogg Opus cues from the archived factory UserDemo. Verify each clip before decoding.
STOCK_CUES = {
    "wakeAudio": (0x6E3C9, 1663, "61d0a91d7658e62c2ee0a940bd8b99e2062c4b760848f0ba2d793c852def4716"),
    "saveAudio": (0x6F7AD, 2012, "c6bcb6322575df4ddaaa266c388d287338e8f857e85d4b5e3d90e8ee6ea2d678"),
    "findAudio": (0x70C1A, 6191, "28b84bcb6f9be8f93139a8e216f847041b4d31fc977291f082a5045ddd4f5de2"),
}


def replace_once(source, old, new):
    if source.count(old) != 1:
        raise ValueError(f"Upstream text changed at {old[:80]!r}")
    return source.replace(old, new)


def adapt_controller(name, source):
    if name == "file_art.c":
        # Keep the same file pages available without old physical-key bubbles.
        clean = {"1": "47", "5": "44", "7": "48", "10": "45", "12": "46"}
        entry = r"frame_(\d+),sizeof\(frame_\d+\),\d+"
        frames = {match[1]: match[0] for match in re.finditer(entry, source)}
        return re.sub(entry, lambda match: frames[clean.get(match[1], match[1])], source)
    if name == "file_flow.h":
        # The touchscreen actions replace these rotating physical-key reminders.
        reminders = ((0, 1), (1, 47), (2, 1), (4, 5), (5, 44), (6, 7), (7, 48),
                     (43, 7), (9, 10), (10, 45), (11, 12), (12, 46))
        for start, end in reminders:
            source = re.sub(rf"(?m)^\{{{start},{end},1,[^\n]+\}},\n", "", source)
        return re.sub(r"(?m)^\{\d+,\d+,3,0,(?:26|409),123,45,45,[^\n]+\},\n", "", source)
    if name == "organize_data.c":
        # Asset 26 and 27 are the strategy arrows. Their slots keep the original layer order.
        start = source.index("const org_layer_t org_layers[]")
        edges = source.index("const org_edge_t org_edges[]")
        layers = re.sub(r"(\{(?:16|17|45|46),)(?:26|27)(?=,)", r"\g<1>-1", source[start:edges])
        layers = re.sub(r"(\{(?:21|22|23),)(?:2|3|31|35)(?=,)", r"\g<1>-1", layers)
        gestures = re.sub(r"(\{\d+,\d+,)2(,0,(?:26|409|30|412),41[23],45,45,)", r"\g<1>0\2", source[edges:])
        # The existing rule title now opens the rule settings.
        gestures = re.sub(r"(\{(?:5,7|18,20),2,0,)43,100,394,101,", r"\g<1>76,360,333,79,", gestures)
        return source[:start] + layers + gestures
    if name not in {"file_ui.c", "organize_ui.c"}:
        return source
    source = replace_once(source, "#include <zlib.h>", "#include <zlib.h>\n#include <esp_heap_caps.h>")
    if name == "organize_ui.c":
        source = replace_once(source, "data=malloc(size)", "data=heap_caps_malloc(size, MALLOC_CAP_SPIRAM)")
        return replace_once(source, "malloc(480*480*sizeof(uint16_t))",
                            "heap_caps_malloc(480*480*sizeof(uint16_t), MALLOC_CAP_SPIRAM)")
    source = replace_once(source, "void *p=malloc(n)", "void *p=heap_caps_malloc(n, MALLOC_CAP_SPIRAM)")
    source = replace_once(source, "esp_gsp_set_image(s->ui,(uint16_t)bind,p,n)",
                          "leef_set_file_image(s->ui,(uint16_t)bind,page,p,n)")
    source = replace_once(source, "        /* The incoming layer must be above the outgoing one in both directions. */\n"
                          "        if (next==0) (void)esp_gsp_component_set_visible(s->ui,layers[1],false);\n", "")
    # Give the original upper-right file action priority over the generic exit zone.
    exit_area = """        if (abs(dx)<20 && abs(dy)<20 && x>340 && y<110) {
            set_active(s,0); s->pressed=false;
            (void)esp_gsp_component_set_visible(s->ui,GSP_LEEF_OBJ_KEY_FILE_OVERLAY,false);
            return;
        }
"""
    source = replace_once(source, exit_area, "")
    return replace_once(source,
                        "e->h) {go(s,e); break;}\n        }\n    }",
                        "e->h) {go(s,e); s->pressed=false; return;}\n        }\n" + exit_area + "    }")


def emit_layout(archive):
    config = json.loads(archive.read(ORIGINAL + "app_hello/ui/main.json"))
    objects = config["objects"]
    if (config["w"], config["h"]) != (480, 480) or len(objects) != 18:
        raise ValueError("Unexpected LEEF screen layout")
    keys = "#pragma once\n" + "".join(
        f"#define GSP_LEEF_OBJ_KEY_{obj['name'].upper()} {index}\n"
        for index, obj in enumerate(objects)
    )
    keys += "#define GSP_LEEF_BIND_FILE_A 0\n#define GSP_LEEF_BIND_FILE_B 1\n"
    (GENERATED / "bundle_gsp.h").write_text(keys)

    def coordinate(obj, axis):
        value = obj[axis]
        return value["default"] if isinstance(value, dict) else value

    body = ['#pragma once', '#include "layout.h"', '', 'inline constexpr Layout leefLayout[] = {']
    for obj in objects:
        name = obj["name"]
        kind = {"label": "Label", "container": "Rectangle"}.get(obj["type"], "Image")
        if name == "orb":
            kind = "Group"
        color = obj.get("fg_color", obj.get("bg_color", "#000000"))
        text = json.dumps(obj.get("text", ""), ensure_ascii=False)
        line = (f'    {{Kind::{kind}, {obj["parent"]}, {coordinate(obj, "x")}, {coordinate(obj, "y")}, '
                f'{obj["w"]}, {obj["h"]}, {obj.get("radius", 0)}, 0x{color[1:]}, '
                f'{str(not obj.get("hidden", False)).lower()}, '
                f'{str(obj.get("text_align") == "center").lower()}, {text}}},')
        body.append(line + f" // {name}")
    (GENERATED / "screen_layout.h").write_text("\n".join(body + ["};", ""]), encoding="utf-8")


def factory_cues(image=STOCK_FIRMWARE):
    sounds = {}
    with image.open("rb") as firmware:
        for name, (offset, size, digest) in STOCK_CUES.items():
            firmware.seek(offset)
            ogg = firmware.read(size)
            if hashlib.sha256(ogg).hexdigest() != digest:
                raise ValueError(f"Factory StackChan cue does not match UserDemo V1.6.2: {name}")
            pcm = subprocess.run(
                ["ffmpeg", "-nostdin", "-loglevel", "error", "-f", "ogg", "-i", "pipe:0",
                 "-f", "s16le", "-ar", "16000", "-ac", "1", "pipe:1"],
                input=ogg, stdout=subprocess.PIPE, check=True,
            ).stdout
            if not pcm or len(pcm) % 2:
                raise ValueError(f"Invalid factory StackChan PCM: {name}")
            sounds[name] = pcm
    return sounds


def emit_blobs(sounds):
    lines = ['#include "assets.h"', 'namespace leef {']
    for name, data in sounds.items():
        lines.append(f"alignas(4) static const uint8_t {name}Data[] = {{")
        lines.extend("    " + ",".join(str(byte) for byte in data[i:i+24]) + ","
                     for i in range(0, len(data), 24))
        lines.extend(("};", f"const Blob {name}{{{name}Data, sizeof({name}Data)}};", ""))
    (GENERATED / "assets.cpp").write_text("\n".join(lines + ["}", ""]))


def extract_workbench(archive):
    prefix = "LEEF/frontend/"
    for member in archive.infolist():
        if member.is_dir() or not member.filename.startswith(prefix):
            continue
        relative = PurePosixPath(member.filename.removeprefix(prefix))
        if relative.is_absolute() or ".." in relative.parts or "\\" in str(relative):
            raise ValueError(f"Invalid workbench path: {relative}")
        destination = WORKBENCH / relative
        destination.parent.mkdir(parents=True, exist_ok=True)
        with archive.open(member) as inp, destination.open("wb") as out:
            match relative.as_posix():
                case "assets/function-one/player.js":
                    out.write(adapt_file_player(inp.read().decode("utf-8")).encode("utf-8"))
                case "assets/organize/player.js":
                    source = inp.read().decode("utf-8")
                    frames = "  const frames = window.LeefOrganizeFrames;"
                    source = replace_once(source, frames, frames + """
  for (const frame of Object.values(frames)) {
    frame.layers = frame.layers.filter(layer => !['415:453', '415:456'].includes(layer.asset));
    frame.links = frame.links.filter(edge => edge.trigger !== 'ON_CLICK' ||
      !['向左滑动', '向右滑动'].includes(edge.name));
    const settings = frame.links.find(edge => edge.trigger === 'ON_CLICK' && edge.name === '反馈 / 智能体气泡');
    if (settings) Object.assign(settings, {name:'规则设置', rect:[81,384,355,84]});
  }""")
                    source = replace_once(source, "      if (!layer) return;",
                                          "      if (!layer || /(?:10|11)$/.test(state)) return;")
                    out.write(source.encode("utf-8"))
                case "assets/hardware-idle/idle.js":
                    out.write(adapt_idle_player(inp.read().decode("utf-8")).encode("utf-8"))
                case _:
                    shutil.copyfileobj(inp, out)


def adapt_file_player(source):
    flow = "  const flow = window.LeefFunctionOneFlow;"
    source = replace_once(source, flow, flow + """
  const reminderFrames = new Set([
    '27:326','27:342','27:358','27:390','27:495','27:600','27:705',
    '44:2590','27:895','27:949','27:1003','27:1055'
  ]);
  for (const [id, frame] of Object.entries(flow)) {
    frame.links = frame.links.filter(edge => {
      if (edge.trigger === 'AFTER_TIMEOUT' && reminderFrames.has(id)) return false;
      return edge.trigger !== 'ON_CLICK' || !['向左切换', '向右切换'].includes(edge.name);
    });
  }""")
    draw = """    function draw(key,...args) {
      const image=frameArt(key);"""
    source = replace_once(source, draw, """    const covers = new WeakMap();
    function cleanCover(key, image) {
      const strip = key === 'carousel-strip';
      if (!image || (!strip && !Object.hasOwn(carousel, key))) return image;
      if (covers.has(image)) return covers.get(image);
      const clean = document.createElement('canvas');
      clean.width = image.naturalWidth || image.width;
      clean.height = image.naturalHeight || image.height;
      const painter = clean.getContext('2d');
      painter.drawImage(image, 0, 0);
      if (strip) {
        painter.fillStyle = '#9ba0ff';
        painter.fillRect(242, 161, 216, 37);
        painter.fillStyle = '#c49bff';
        painter.fillRect(708, 161, 225, 37);
      } else {
        painter.fillStyle = key === '27:374' ? '#c49bff' : '#9ba0ff';
        painter.fillRect(250, 358, 213, 32);
        painter.imageSmoothingEnabled = false;
        painter.drawImage(image, 322, 428, 1, 84, 203, 428, 104, 84);
      }
      covers.set(image, clean);
      return clean;
    }

    function draw(key,...args) {
      const image=cleanCover(key,frameArt(key));""")
    source = replace_once(source, "        draw('down',158,339,186,173);\n", "")
    paint = "    function still(key,dialogOpacity=1,now=performance.now()) {"
    source = replace_once(source, paint, """    function clearNavigation(key) {
      // The original artwork has arrow buttons painted in the margins.
      const hasDialog = /^(已复制路径|已打开文件|恢复前确认|正在恢复|恢复结果)/.test(flow[key]?.name || '');
      const inset = hasDialog ? 46 : 78;
      ctx.fillStyle = '#000';
      ctx.fillRect(26, 129, inset - 26, 52);
      ctx.fillRect(size - inset, 129, inset - 26, 52);
    }

""" + paint)
    source = replace_once(source, "      if(!dialog)paintSpeech(key,now);",
                          "      clearNavigation(key);\n      if(!dialog)paintSpeech(key,now);")
    source = replace_once(source, "      paintSpeech(from,performance.now(),1-t);",
                          "      clearNavigation(to);\n      paintSpeech(from,performance.now(),1-t);")
    source = replace_once(source, "“按下左（A）键，帮你总结文件”", "正在查看文件内容")
    return replace_once(source, "“按一下左键，找到最新的版本”", "正在查看历史版本")


def adapt_idle_player(source):
    source = replace_once(source, "['我帮你整理好桌面的文件了。', '短按右键就能查看。']",
                          "['我帮你整理好桌面的文件了。']")
    source = replace_once(source, "['按一下，我帮你找回文件的情境']", "[]")
    source = replace_once(source, "['长按右键，我先替你把文件收好。']", "[]")
    return replace_once(source, "['我帮你存好 ' + count + ' 份文件了，', '短按右键就能查看。']",
                        "['我帮你存好 ' + count + ' 份文件了。']")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--archive", type=Path, default=ARCHIVE)
    parser.add_argument("--stock-firmware", type=Path, default=STOCK_FIRMWARE, help="Original StackChan UserDemo V1.6.2.")
    parser.add_argument("--workbench", action="store_true", help="Also unpack the original desktop UI.")
    options = parser.parse_args()
    with options.archive.open("rb") as source:
        if hashlib.file_digest(source, "sha256").hexdigest() != ARCHIVE_SHA:
            parser.error("Windows source archive SHA-256 does not match the recorded LEEF delivery.")
    sounds = factory_cues(options.stock_firmware)
    GENERATED.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(options.archive) as archive:
        for component in CONTROLLERS:
            raw = archive.read(ORIGINAL + "app_hello/" + component)
            name = Path(component).name
            source = raw.decode("utf-8").replace("\r\n", "\n")
            (GENERATED / name).write_text(adapt_controller(name, source), encoding="utf-8")
        emit_layout(archive)
        emit_blobs(sounds)
        if options.workbench:
            extract_workbench(archive)
    subprocess.run(["node", str(PROJECT / "export_portraits.mjs"),
                    str(PROJECT.parents[1] / "web/prototype.html"), str(GENERATED)], check=True)
    print(f"LEEF source, layout, and artwork prepared in {GENERATED}")
    if options.workbench:
        print(f"Original desktop workbench unpacked to {WORKBENCH}")


if __name__ == "__main__":
    main()

