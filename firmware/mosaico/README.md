# ESP-Mosaico 的 LEEF 触屏语音

三种开启方式，都走同一条 Mac → MOSS → 板载扬声器链路：

| 方式 | 操作 | 录音 |
|---|---|---|
| **长按左键（主方式）** | 按住左键约 0.5 秒，屏幕显示「我在听，请说话」后边按边说，松手发送 | 按住时长，最长 5 秒；不足 0.3 秒视为误触 |
| 轻点屏幕 | 待机画面中央轻点 | 固定 5 秒 |
| 语音唤醒 | 说「Hi，乐鑫」（需 WakeNet 模型） | 固定 5 秒 |

左键短按、右键短按/长按保持原功能。1.0.1 还修正了触摸灵敏度（翻页动画中的触摸不再丢失、按下点命中、32 px 统一点击容差），不改动任何画面设计。

将 ESP-Mosaico 通过 USB 接到 Mac。启动语音桥接后，轻点设备待机画面中央，说话约五秒。设备录下 16 kHz 单声道音频，Mac 通过 ESP-Iris 取出本轮录音并发送给 `moss-live-1.0`，再把回复文字和 24 kHz PCM 送回设备。设备使用原有的字幕组件和扬声器播放队列。WakeNet 模型可用时，“Hi，乐鑫”也可开启一轮。

## 准备和编译

固件源码取自原 Windows 交付包。以下命令从 `hardware/mosaico` 运行，生成独立的 Mosaico 工作区。ESP-IDF 使用原项目锁定的提交 `7b9cc1ac79f865983f59bb8ff3ff43eb74ff1dbe`，目标为 `esp32s31`。

```sh
python3 prepare.py /tmp/leef-moss
cd /tmp/leef-moss/LEEF/leef-mosaico
python3 submodule/esp-mosaico-utils/mosaico-tools/skills/idf-low-noise-build/scripts/idf_low_noise_build.py --project projects/leef_avatar doctor
python3 submodule/esp-mosaico-utils/mosaico-tools/skills/idf-low-noise-build/scripts/idf_low_noise_build.py --project projects/leef_avatar build
```

固件版本为 `leef_avatar 1.0.1`。安装前用原项目的 `mosaico.py iris device-status --inventory` 核对实机身份和分区表。设备仍在原版应用时，新增的语音 RPC 不可用。仅在用户确认后根据原项目的更新流程安装固件。

## 运行 Mac 语音桥接

从本目录启动下列命令。终端会隐藏 API Key 的输入，也可从进程环境提供 `MOSS_API_KEY`。桥接进程通过 USB 连板，板子无需连接 Wi-Fi。

```sh
uv run --no-project --python 3.12 --with websockets==15.0.1 --with 'python-socks[asyncio]' \
  python bridge.py --project /tmp/leef-moss/LEEF/leef-mosaico/projects/leef_avatar
```

多个设备在线时用 `--device-id` 指定 ESP-Iris 的设备 ID。屏幕提示可以说话后再开口。用 Ctrl+C 结束桥接。模型收到的是主动触发的一轮录音。[MOSS Live 接口](https://platform.moss.cn/docs/reference/moss-live/)
