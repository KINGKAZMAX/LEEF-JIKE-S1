# Windows x64 归档接入

## 归档与可复用内容

2026-12-05 13:49–13:52（北京时间）在 macOS 只读抽查源代码、依赖元数据和二进制标头。

| 项目 | 核对结果 |
| --- | --- |
| 原始归档 | 本机主工作区 `.incoming/2026-12-05/LEEF-Windows-x64-20261205.zip`，118,372,226 字节（约 112.89 MiB）。SHA-256 为 `7e92046655007a6eb482f23a390b40a921aa04fdb5175889bb5b84a9355391a7`。原 ZIP 留在本地归档。 |
| 结构 | 5,179 个条目统一位于 `LEEF/`。ZIP CRC 通过；路径在 Windows 大小写不敏感比较下无冲突，未发现上级路径或符号链接条目。 |
| x64 运行时 | `runtime/python.exe`、`pythonw.exe` 和 `python310.dll` 的 PE 标头均为 AMD64（`0x8664`）。`版本记录.json` 标为 CPython 3.10.6，列出 17 个 Iris 主机依赖，包内依赖元数据均匹配。 |
| 工作台 | `frontend/prototype.html` 为 Windows 专用 V64，SHA-256 为 `24bce6904adc5cabaa3f39ae8d20c40332acb971aa3592ec9b0a11c7634bb81d`。复用同目录的素材、三处交互脚本改动、桥接 JS/CSS 和 Python 宿主。 |
| 板卡项目 | `leef-mosaico/projects/leef_avatar`，记录的目标为 ESP32-S31，应用 1.0.0，IDF 固定到 `7b9cc1ac79f865983f59bb8ff3ff43eb74ff1dbe`。以实读板卡及所运行应用版本为现场证据。 |
| 固件更新包 | `firmware-update/LEEF-1.0.0-system-update.irisfw` 的 SHA-256 为 `c5b1083adbb0bd934a03cdde98d3b1f34706ad0e5bc277bdb2e8f1faa96e2972`。CRC 通过，清单目标为芯片 ID 32、16 MiB。含应用、界面资源、语音模型和分区表。四个组件的长度和哈希均与清单一致，镜像内的应用名、版本及 ELF 摘要与版本记录一致。 |

## Windows 接入顺序

1. 在 Windows x64 的本地可写目录整包解压，保留 `LEEF/` 和所有子目录。在清洁用户环境先用现有已装 1.0.0 的 ESP-Mosaico，接一根已确认能传数据的 USB 线。关闭占用同一端口的工具。
2. 双击 `Start LEEF.cmd`。脚本清理 Python 路径相关变量，使用包内 `runtime/python.exe` 运行 `prepare_runtime.py`。后者在首次启动或迁移到新目录时在用户状态目录 `%LOCALAPPDATA%\esp-mosaico\runtimes\esp-iris` 下按需建立 Iris 环境，引入随包依赖，通过导入检查后写入指纹。正常准备流程没有 pip 安装步骤。若指纹异常，通用网关含依赖安装后备，离线冷启动需实测。常规启动交给 `pythonw.exe`。故障定位可在解压目录运行 `& '.\Start LEEF.cmd' --serve`，只启动本地服务并在终端查看状态。
3. `frontend/desktop/launch.pyw` 查找 Edge 或 Chrome，以应用窗口打开 `/prototype.html?aipc=1`，本地服务绑定 `127.0.0.1`，端口依次尝试 `8547`、`8546`。专用浏览器配置位于 `%LOCALAPPDATA%\LEEF\aipc-v64\browser-usb`。关闭后复测进程、端口和设备释放。
4. 编辑时双击 `Edit Frontend.cmd`，在 VS Code 打开 `frontend/prototype.html`，没有 VS Code 时会打开文件夹。保存后刷新工作台，使用解压副本测试，原 ZIP 保持可恢复。硬件屏幕工程的页面布局在 `components/app_hello/ui/main.json`。板端界面和更新由硬件工作线负责。

## API 已有状态

静态检查了启动脚本、桌面宿主、主原型和前端桥接资产。包内启动路径未发现桌面文本模型设置或调用。`prototype.html:2392–2395` 与 `prototype.html:2607–2612,2767–2781` 的本地存储用于外观和模拟第三空间，端口变化会切换浏览器存储来源。`assets/aipc-desktop/hardware-link.js:40–64` 的请求用于本机硬件通信。另有浏览器语音识别入口，现场回归时单独检查权限与联网行为。归档另有板端 Qwen 客户端从 NVS 读取配置。静态检查无法确认板上有无有效设置或服务额度。随包第三方源码的 `factory_network_credentials.h:6–7` 有两个非空网络配置宏，真实性及运行时用法未确认。对外分发前核对分发授权和这些字段，避免复制任何值。桌面提取需在宿主新增在线入口。

协调分支 `47d7229` 的单份合成文本测试记录了 `deepseek-v4-pro` 与 `qwen3.5-397b-a17b` 均 HTTP 200，核对 3/3 字段，单次分别为 3.61 秒和 21.93 秒。可据此选候选模型做 [两份近邻样本](fixtures/cases.json) 回归。Windows 集成、凭据注入和现场网络实测仍待确认。 [ABC AI 文档](https://abc-ai.cn/docs)

## V64 与公网 V84

Windows 包的首页与原 V64 首页逐字节一致。桌面 V64 与原 V64 的 432 个共用路径中，有 428 个 CRC 和大小一致。四个特化文件为 `prototype.html`、`assets/function-one/player.js`、`assets/hardware-idle/idle.js`、`assets/organize/player.js`。另五个新增文件是桌面桥接 JS/CSS、Python 宿主／桥接及旧入口重定向脚本。此组合保留于 Windows 编辑副本。

Web 分支已于 `9713080` 导入独立 V84 网站包。该包原型的 SHA-256 为 `8a05b31883e475d0e452fbadadc3032f0f444d926d0a9c83bb5e67252ae8ec2d`，包内无桌面桥接目录。Web 工作线负责 V84 的部署、公开入口、手机回归和二维码。导入提交只证明源码入库，公网版本以 Web 工作线的部署验证为准。桌面侧借用视觉或文案时逐项移植并回归 V64 联动。发布公网包时检查发布目录，排除 Windows 运行时、固件包、桌面桥接和任何凭据。

<small>源证据位于归档内。入口与运行时为 `Start LEEF.cmd:3–18`、`Edit Frontend.cmd:3–8`、`prepare_runtime.py:19–51`。窗口、端口及限制见 `frontend/desktop/launch.pyw:26–39,54–117,129–207`。版本及闪存更新说明见 `先读我.txt:10–18`、`版本记录.json` 和 `leef-mosaico/docs/mosaico-cli_CN.md`。</small>

[板屏与按键协议](usb-protocol.md) · [验收及取证](bench.md)
