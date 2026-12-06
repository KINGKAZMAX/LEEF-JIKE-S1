# LEEF Windows x64 与 ESP 固件契约

## Windows 包与目标板

2026-12-05 静态查阅用户提供的 `LEEF-Windows-x64-20261205.zip`。包内 `LEEF/先读我.txt` 指定 Windows x64、Edge 或 Chrome，以及已装 LEEF 的 ESP-Mosaico。固件版本记录、工程 `sdkconfig.defaults` 和更新包一致指向 **ESP32-S31 上的 `leef_avatar 1.0.0`**。应用镜像头也标记芯片 ID 32。乐鑫将 ID 32 对应到 S31，ID 9 对应到 S3。ESP-Mosaico 的屏、应用 USB 和恢复环境需按实板修订确认。赛场若领到 ESP32-S3-DevKitC-1，应按 `esp32s3` 目标与实板 GPIO 单独验证。[乐鑫芯片 ID 定义](https://github.com/espressif/openocd-esp32/blob/master/tcl/target/esp_common.cfg) · [ESP-Mosaico 板卡指南](https://docs.espressif.com/projects/esp-dev-kits/en/latest/esp32s31/esp-mosaico/user_guide.html) · [ESP32-S3-DevKitC-1 指南](https://documentation.espressif.com/api/resource/path/docs/projects/esp-dev-kits/en/latest/esp32s3/esp32-s3-devkitc-1/user_guide_v1.1.html)

| 证据 | 静态核对结果 |
| --- | --- |
| 外层 ZIP SHA-256 | `7e92046655007a6eb482f23a390b40a921aa04fdb5175889bb5b84a9355391a7` |
| 包内更新项 | `LEEF/firmware-update/LEEF-1.0.0-system-update.irisfw`，SHA-256 为 `c5b1083adbb0bd934a03cdde98d3b1f34706ad0e5bc277bdb2e8f1faa96e2972`，与 `LEEF/版本记录.json` 一致 |
| 更新清单 | `esp-iris-system-update/0.2`，发布版本 `1.0.0`，目标芯片 ID 32、Flash 16 MiB，最低恢复版本 `0.2.0` |
| 更新组件 | `partition-table.bin`、`ota_0.bin`、`ui_apps.bin`、`model.bin` 的大小及 SHA-256 均与清单相符，分区表 SHA-256 与目标布局摘要一致。包内缺少发布者签名 |
| 应用镜像 | `leef_avatar 1.0.0`，ESP-IDF 提交 `7b9cc1ac79f865983f59bb8ff3ff43eb74ff1dbe`。镜像描述符记录编译时间 `2026-11-21 19:41:59`（未注明时区）。包内同值的 ELF 摘要来自镜像描述符和版本表，实板运行版本待读回 |

## 现有 ESP-Iris 联动

Windows 工作台通过 `Start LEEF.cmd` 启动。浏览器在 `127.0.0.1` 工作台内向 `/__leef_hardware` 发送客户端 ID、文件查看或整理画面、结果计数、已处理键序号和焦点状态。桌面进程通过 `mosaico.py leef-screen-link` 访问 Iris Gateway。项目配置将高速应用 USB 交给 ESP-Iris，以 TinyUSB 双 CDC 接口承载，USB 产品名为 `ESP-Iris Mosaico leef_avatar`。优先用实板机身 USB 数据口验证这一链路。设备枚举仍需和板号、应用信息及 RPC 响应交叉确认。[ESP-Iris 组件说明](https://components.espressif.com/components/espressif/esp_iris/versions/0.2.0/readme)

| 边界 | 包内实现 |
| --- | --- |
| ESP-Iris 请求 | 服务 `0x4C45`、方法 `10`。15 字节小端结构 `<BBBBIIBBB>`，字段依次为协议版本、场景、页、规则掩码、客户端会话、已处理键序号、三项结果计数。当前协议版本为 `1` |
| ESP-Iris 响应 | 8 字节头 `<BBBBI>` 回传版本、当前场景、页、规则和最新键序号，后接最多 8 个队列键码 |
| 按键映射 | 交互子板源码将左短/左长映射到 `5/6`，右短/右长映射到 `4/7`，在释放时上报，以 550 ms 区分长按。桌面前端把左键解释为 `A`，右键解释为 `S`。实物位置和事件需现场复测，子板 GPIO 依插槽映射 |

可追溯源文件为 ZIP 内的 `LEEF/frontend/assets/aipc-desktop/hardware-link.js`、`LEEF/frontend/desktop/hardware_link.py`，以及 `LEEF/leef-mosaico/projects/leef_avatar/` 下的 `tools/desktop_link.py`、`main/main.c`、`components/app_hello/app_hello.c`、`components/app_vacuum/app_vacuum.c` 和两份 `sdkconfig*.defaults`。固件也启用了 TCP，并提供可注入同一键队列的 RPC。实物采证应核对 Gateway 实际使用 USB，并同时拍到按键、板屏和桌面响应。V64 使用包内演示资料，真实文件或网页恢复需依桌面对应流程另行实测。

桌面工作分支 `codex/leef-s1-desktop` 的 `desktop/usb-protocol.md` 定义了独立的 USB 串口 JSONL 草案，用 `session_id`、`action_id`、`event_id` 和终态 ACK 关联资源恢复。该草案可供匹配的 S3 台架实现。若后续复用 Iris 键事件驱动真实恢复，由桌面端在当前已批准预览内关联动作，重连、换预览、取消和重复键均需按桌面验收复测。现有方法 10 的 ACK 仅表示消费键队列。

## 现场复用与更新条件

1. 首选已经装好匹配版本的 ESP-Mosaico 与该 Windows 包。先拍板卡和 USB 口丝印，核对芯片、PCB 修订、Windows COM 枚举、当前应用和版本。保持当前固件运行，验证一次电脑切换页面后板屏同步、一次实体按键后桌面响应，再测拔插与重连。逐项填写现场表。
2. 板型、芯片或运行版本未知或不符时，先保留现有固件。必须更新时，先确认精确设备身份、PCB 修订、16 MiB Flash、分区布局兼容性、恢复版本及现场许可。按包内 `leef-mosaico/docs/mosaico-cli_CN.md` 核准目标并使用对应的 Iris 系统更新入口，更新后读回版本再验证联动。此包包含分区表，不能当作通用串口固件或 S3 镜像刷写。
3. 只有 ESP32-S3 时，先在匹配的 S3 板上采一条独立的真实按键串口，再考虑启用 S3 的 JSONL 联动。发布前用样机读回结果确定能宣称的板型、固件和实际演示范围。[硬件现场验证表](../../hardware/现场验证.md)
