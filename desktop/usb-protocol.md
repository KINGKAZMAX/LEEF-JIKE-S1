# Windows 工作台与 ESP-Iris

以 Windows 包中 `leef_avatar 1.0.0` 的实际链路为基线。原赛前自定义 JSONL 串口方案留在 Git 提交 `61f1f5c`。若现场仅有 S3-DevKitC，应按硬件分支 `acc785e` 的独立 S3 验证路径执行。接入时复用 Mosaico、ESP-Iris USB 及 LEEF 的专用 RPC。

## 包内协议

| 边界 | 源码与契约 |
| --- | --- |
| 浏览器 → Windows 宿主 | `frontend/assets/aipc-desktop/hardware-link.js:19–20,40–70,85–98`。V64 桌面模式轮询本地 `POST /__leef_hardware`，请求含浏览器 `client`、按键 `ack`、三项 `view`、可选 `stats` 及前台状态。浏览器接收 `status`、视图、`sequence` 和按键列表。 |
| 宿主 → 设备辅助进程 | `frontend/desktop/hardware_link.py:25–38,69–108`。宿主校验请求和视图范围，调用包内 `mosaico.py leef-screen-link`。两进程通过标准输入输出通信，输入为十六进制编码的一行包，返回为 JSON。 |
| Iris RPC 与板端 | `leef-mosaico/projects/leef_avatar/tools/desktop_link.py:19–45` 和 `main/main.c:21–65`。本机网关转发 LEEF 服务 `0x4C45` 方法 `10`。协议 v1 请求为 15 字节小端结构 `<BBBBIIBBB>`，含视图、会话、已收按键序号和三项统计。响应为 8 字节小端 `<BBBBI>` 加最多 8 个按键码。 |
| USB 设备通道 | `projects/leef_avatar/sdkconfig.defaults:17–29,43–47,67–73` 为 Iris TinyUSB CDC，配置两个 CDC 接口。随包 Iris 工具使用 pySerial 打开匹配端口，115200 为主机 CDC 设置，传输采用 Iris v2 二进制帧。Windows 以接口枚举识别动态分配的 COM 号。调试、下载接口和应用数据端口以实板枚举核对。 |
| 屏幕与按键 | `components/app_hello/app_hello.c:73–126` 维护当前会话和按键队列。按键码 `4/5/6/7` 分别为右键 Files 短按、左键 Action 短按、左长按、右长按，网页映射为 `S/A/A 长按/S 长按`。浏览器的 ACK 向板端确认已消费的按键序号。固件当前检测按键释放，长按阈值 550 ms，最多各返回一批 8 个排队事件。实物键位和阈值以本次台架记录为准。 |

Windows 工作台 HTTP 端口与 Iris 网关是不同进程的入口。包内 managed gateway 默认绑定 `127.0.0.1` 并动态分配端口。桌面入口不传设备 ID，辅助进程按平台规则自动选择，多板候选存在时需验证拒绝或明确指定设备。现场先接一台已经确认的板。辅助进程连续失败三次会清理旧会话并重新接入，拔插、焦点切换和按住按键期间的结果要实测。固件还编译了 TCP 通道，采证时确认 Gateway 实际选择的是 USB。

## 受控恢复的接入点

包内 RPC 负责板屏及键盘式导航。保留按键序号 ACK 来同步输入，桌面宿主另管单次恢复授权及逐项结果。首次接入沿用已识别的实体按键事件，经实物确认一键确认、另一键取消。固件还允许程序化事件进入同一按键队列，序号本身无法证明输入来自实体键。开放真实资源前须验证恢复入口能区分实体输入或阻止程序化输入进入授权链。长按、重复或过期事件的打开次数为 0。断连和重启需要新会话、新预览与一次新的按键边沿。

固件侧先用现有 1.0.0 核对板号、接口、运行版本和按键。在专用测试板上验证 `.irisfw` 更新前，核对目标芯片、闪存布局、Recovery 版本和支持的 Iris 更新路径。该包声明要求最低 Recovery 0.2.0。更新会写入应用与分区表，从硬件工作线安排。交付闭环优先使用现有固件，不将更新列为开机动作。

[乐鑫 ESP-Mosaico 用户指南](https://docs.espressif.com/projects/esp-dev-kits/en/latest/esp32s31/esp-mosaico/user_guide.html) · [ESP-Mosaico BSP](https://github.com/esp-mosaico/esp-mosaico-bsp) · [Mosaico 固件更新说明](https://mosaico.ai/en/faq)
