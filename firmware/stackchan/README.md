# LEEF 在 M5Stack StackChan K151 上的烧录与验收

本机目标是已有 StackChan UserDemo V1.6.2 烧录记录的 **M5Stack StackChan K151**。LEEF 镜像包含十二种动态角色、文件情境与恢复、下载和桌面整理、拍照、语音对话和录音回放，通过底座 USB-C 与本机 Web 联动。

## 接线后烧录

1. 使用可传数据的 USB-C 线连接底座。机身接口也能传数据，官方推荐底座。若串口没有出现，按住 microSD 卡槽旁的 **RST** 约 3 秒，看到绿灯后松手进入下载模式。关闭占用实机串口的工作台或串口监视器。[M5Stack 下载模式和原厂恢复](https://docs.m5stack.com/en/StackChan)
2. 在本目录执行以下命令。脚本先校验镜像与 SHA-256、识别 ESP32-S3 的 16 MB Flash 并核对原烧录记录中的设备标识，再完整备份原 Flash，写入、回读校验并重启。多个端口时加 `--serial /dev/cu.usbmodem实际端口`。[Espressif esptool 指令](https://docs.espressif.com/projects/esptool/en/latest/esp32s3/esptool/basic-commands.html)

   ```sh
   cd firmware/stackchan
   uv run --offline --no-project --with esptool==5.7.0 python deploy.py flash --release camera-dialogue
   ```

3. 屏幕启动后依照下方验收表操作。烧录镜像为 [LEEF-StackChan-K151.bin](release/camera-dialogue/LEEF-StackChan-K151.bin)，写入偏移为 `0x0`，校验记录见 [SHA256SUMS](release/camera-dialogue/SHA256SUMS)。

需要恢复本次烧录前的状态时，使用脚本输出的本机整片备份文件进入下载模式回滚。需要恢复出厂版本时，在 M5Burner 搜索 **StackChan**、勾选 **Only Official**、选择官方 UserDemo 后烧录。既有原厂镜像与原烧录记录保存在同级 `StackChan/firmware` 目录。[M5Stack 原厂固件恢复](https://docs.m5stack.com/en/StackChan)

```sh
uv run --offline --no-project --with esptool==5.7.0 python deploy.py restore --image '/完整路径/备份.bin'
```

## 触屏、语音与 Web 联动

| 操作 | 预期结果 |
| --- | --- |
| 待机左右滑动 | 十二种原版形态按序循环，覆盖全宽触摸。轻微漂浮、呼吸、眨眼和入场滑移均在设备端渲染。 |
| 待机上滑 | 打开文件前情。卡片内可点击和滑动。进入工作环境后点「恢复工作情境」，勾选恢复项并确认或撤回。点右上角空白处可回待机。 |
| 待机下滑 | 打开功能卡片。左右滑动切换「下载整理」「桌面整理」「拍照」「语音对话」「语音自检」，点按进入，上滑回待机。 |
| 轻触角色 | 播放 K151 原厂提示音。约 30 秒闲置会渐入休息。 |
| 滑到「语音自检」后点按 | 主动启动两秒本机录音并由扬声器回放。 |
| 点按机身顶部 | 待机时可唤醒，长按可休息。顶部滑动也可换形态。 |
| Web 工作台点「打开 LEEF 触屏」 | 网页镜像固件画面，滑动和点按走机身同一套触屏处理。原工作台的文件与整理流程继续双向同步。关闭原工作台后约 2.5 秒恢复设备本地控制。 |

烧录并重启后，从本目录启动 Web 桥接，打开命令打印的 `127.0.0.1` 工作台。工作台使用 Windows 交付包的演示样本，设备和页面通过底座 USB 串口双向同步。原厂提示音及录音回放在设备侧运行。麦克风与扬声器按 CoreS3 官方示例轮流使用 I²S。[CoreS3 录音与回放](https://docs.m5stack.com/en/arduino/m5cores3/mic) · [M5Unified PCM 播放](https://docs.m5stack.com/en/arduino/m5unified/speaker_class#playraw)

```sh
uv run --offline --no-project --with pyserial==3.5 --with websockets==15.0.1 python workbench_link.py
```

## 官方规格与开发资料

| 模块 | K151 官方规格 |
| --- | --- |
| 主控 | CoreS3，ESP32-S3 双核 LX7 240 MHz，16 MB Flash，8 MB PSRAM |
| 前屏和头部触摸 | 2.0 英寸 320×240 IPS LCD，RGB565，FT6336U 电容多点触屏；顶部为 Si12T 三段触摸 |
| 声音 | ES7210 双麦克风；AW88298 16 位 I²S 功放、1 W 扬声器 |
| 有线与无线 | 双 USB-C 可传数据，USB CDC/OTG，2.4 GHz Wi-Fi、BLE、UART、I²C |
| 其它 | 0.3 MP 摄像头、九轴 IMU、光距传感器、microSD、NFC、红外、12 颗 RGB 灯、550 mAh 电池、双舵机 |

[StackChan K151 完整规格与操作](https://docs.m5stack.com/en/StackChan#specifications) · [CoreS3 原理与接口](https://docs.m5stack.com/en/core/CoreS3)

- **原厂交互与恢复。** 官方主页左右滑切换功能，点按进入。原厂 AI 助手支持语音/触屏唤醒和闲置表情，原厂设置页有麦克风、RGB 和舵机测试。M5Burner 恢复对应的 StackChan UserDemo。[官方 StackChan 使用与恢复指南](https://docs.m5stack.com/en/StackChan)
- **Arduino / PlatformIO 二次开发。** 使用 CoreS3 板型、M5Unified/M5GFX 和 StackChan BSP。屏幕触摸使用 M5Unified 的坐标和状态，顶部三段触摸参考 BSP 的 TouchSensor 示例。UiFlow2 入口见官方教程。[M5Stack Arduino BSP](https://github.com/m5stack/StackChan-BSP) · [顶部触摸示例](https://github.com/m5stack/StackChan-BSP/blob/main/examples/TouchSensor/TouchSensor.ino) · [M5Unified 触屏接口](https://docs.m5stack.com/en/arduino/m5unified/touch_class) · [PlatformIO CoreS3 板型](https://docs.platformio.org/en/latest/boards/espressif32/m5stack-cores3.html)
- **原厂固件源码。** M5Stack 公布固件、App、遥控器与服务端。官方固件目录以其 README 指定的 ESP-IDF 为准，当前文档流程为获取依赖、`idf.py build`、`idf.py flash`。社区 Stack-chan 的 Moddable Host/MOD 是另一条开发路线。[M5Stack 原厂源码](https://github.com/m5stack/StackChan) · [ESP-IDF 构建说明](https://github.com/m5stack/StackChan/blob/main/firmware/README.md) · [社区 Stack-chan](https://github.com/stack-chan/stack-chan)

## 拍照与原厂语音

[候选镜像](release/camera-dialogue/LEEF-StackChan-K151.bin)可用现有脚本校验。确认 K151 底座数据线接好后，用 `flash --release camera-dialogue` 走识别原设备、备份、写入、校验和重启流程。

```sh
uv run --offline --no-project --with esptool==5.7.0 python deploy.py check --release camera-dialogue
```

- **拍照。** 在功能卡片滑到「拍照」，点按拍摄。CoreS3 的 GC0308 摄像头拍一张 320×240 照片，USB 同步给本机工作台。下滑重拍，点按照片开始看图问答，上滑返回。[CoreS3 摄像头示例](https://docs.m5stack.com/en/arduino/m5cores3/camera) · [Espressif 摄像头驱动](https://github.com/espressif/esp32-camera)
- **对话。** 点按「语音对话」开始 16 kHz 单声道录音，再点一次结束，最长约 6 秒。转写在原版紫色面板中显示，回复以角色下方的紫色气泡呈现。收音、识别、思考和播报各有动效。播完下滑重听，点按继续说，上滑返回。[CoreS3 麦克风与扬声器示例](https://docs.m5stack.com/en/arduino/m5cores3/mic)
- **看图问答。** 仅在点按照片开启的这一轮，原厂智能体可以用小智的相机工具请求选中的照片。后续点按开始普通语音对话。照片、文字和回复保存在桥接进程内存中。[小智相机工具协议](https://github.com/78/xiaozhi-esp32/blob/v2.5.2/docs/mcp-protocol.md)

Web 触屏可直接打开 `http://127.0.0.1:8547/assistant`。正式对话使用 StackChan World 绑定的原厂小智智能体，普通话音色在官方 App 的智能体设置里选择，桥接原样使用该会话返回的语音。桥接需要由原厂会话提供 `LEEF_STACKCHAN_WS_URL`、`LEEF_STACKCHAN_TOKEN`、`LEEF_STACKCHAN_DEVICE_ID`、`LEEF_STACKCHAN_CLIENT_ID`，以及系统 Opus 库。若原厂指定 WebSocket 协议版本，可设 `LEEF_STACKCHAN_PROTOCOL`，默认版本为 1。配置由本机桥接进程读取。看图问答使用原厂会话授权的 HTTPS 视觉服务。[M5Stack 原厂绑定和音色设置](https://docs.m5stack.com/zh_CN/StackChan) · [原厂 App 音色实现](https://github.com/m5stack/StackChan/blob/main/app/lib/view/popup/xiaozhi_welcome_page.dart) · [小智 WebSocket 协议](https://github.com/78/xiaozhi-esp32/blob/v2.5.2/docs/websocket_zh.md)

Codex 演示用示例照片和文字、模拟录音及原厂固件内置提示音，经过固件手势、虚拟串口和模拟扬声器。原厂在线会话与真实麦克风、相机和扬声器待实机验收。

## 重建和验收

LEEF 的固件入口在 `src/main.cpp`，表情与布局在 `src/screen.cpp`。原 Web 画册的十二种几何和核心图案由 `export_portraits.mjs` 光栅化，构建时写入固件。[十二种 GIF](release/LEEF-StackChan-12-GIFs.zip)从同一套本机渲染导出。Web 双向联动由 `workbench_link.py`、`workbench_bridge.js` 和原工作台控制器配合。唤醒、收进资料和找到图片三个提示音由 `prepare.py` 从本机留档的原厂 `StackChan-UserDemo-V1.6.2.bin` 提取。脚本核对每段原始 Opus 的 SHA-256 后，写入 16 kHz、16 位、单声道 PCM。

重建需要项目原始交付 ZIP、原厂 UserDemo V1.6.2 镜像、FFmpeg、Node.js、`rsvg-convert` 和 PlatformIO。若原厂镜像移到其他位置，给 `prepare.py` 传 `--stock-firmware`。现有发布镜像可在确认接线后直接使用。

```sh
python3 prepare.py --workbench
uv run --offline --no-project --python 3.12 --with platformio==6.1.19 pio run
uv run --offline --no-project --with esptool==5.7.0 python deploy.py pack --release camera-dialogue
uv run --offline --no-project --with esptool==5.7.0 python deploy.py check --release camera-dialogue
```

实机验收从冷启动开始，依次检查左右滑切换、上下滑进入流程、触屏点按范围、顶部三段触摸、内置语音和录音回放，最后在 Web 工作台验证显示、形态及触摸事件的双向同步。录音音量与噪声、屏幕帧率、真实 USB 脱机恢复以接线后的结果为准。
