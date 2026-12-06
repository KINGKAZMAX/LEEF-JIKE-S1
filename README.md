<div align="center">

<img src="docs/readme/cover.png" alt="LEEF-桌面文件智能管理助手" width="100%" />

# LEEF-桌面文件智能管理助手

**指向文件，接上上次工作。**

桌边硬件 + 文件智能体 · 2026 同济大学济客松 S1 参赛作品 · 方向：类脑记忆与个人智能终端

[![Status](https://img.shields.io/badge/status-Hackathon%20S1-4b3cf5)](docs/competition/official-rules.md)
[![Platform](https://img.shields.io/badge/platform-Web%20%7C%20Windows%20%7C%20ESP32--S3-6c5ce7)](#五烧录固件)
[![Live Demo](https://img.shields.io/badge/demo-GitHub%20Pages-2ea44f)](https://kingkazmax.github.io/LEEF-JIKE-S1/)
[![License](https://img.shields.io/badge/license-TBD-lightgrey)](#license)

**[在线体验](https://kingkazmax.github.io/LEEF-JIKE-S1/)** · [完整演示视频](pitch/video/LEEF-Web全功能演示.mp4) · [项目汇报 PDF](pitch/slides/Motech-LEEF：桌面文件智能管理助手.pdf) · [A1 海报 & 易拉宝](#a1-路演海报--易拉宝) · [资产包下载](https://github.com/KINGKAZMAX/LEEF-JIKE-S1/releases/tag/s1-assets) · [English](README.en.md)

</div>

---

## 目录

1. [项目简介](#一项目简介)
2. [视频演示](#二视频演示)
3. [Web 端交互与三维展示](#三web-端交互与三维展示)
4. [美术资产与表情包](#四美术资产与表情包)
5. [烧录固件](#五烧录固件)
6. [硬件结构](#六硬件结构)
7. [桌面端与系统架构](#七桌面端与系统架构)
8. [项目汇报与海报](#八项目汇报与海报)
9. [仓库结构](#九仓库结构)
10. [快速开始](#十快速开始)
11. [实现状态](#十一实现状态)

## 一、项目简介

LEEF 是为同时推进多个项目、经常被打断的知识工作者设计的桌边文件助手。回到电脑前，人常常想不起任务做到哪一步、下一步该做什么，相关资料也散落各处。

LEEF 读取用户选中的文件，提炼出「任务、进度、下一步」，每条结论都标出原文行号和引文；用户按下实体键确认后，电脑恢复相关的文件和网页。

```
明确选中文件 → 提取带行号引证的前情 → 桌边小屏显示 → 物理键确认 → 恢复预先批准的资源
```

| 能力 | 说明 |
| --- | --- |
| 智能理解文件 | 从选中的文件里提取 `task` / `progress` / `next_step`，每项附行号和逐字引文；没有依据时显示「证据不足」 |
| 智能恢复工作情境 | 按实体键确认后，打开上次关联的文件和网页（白名单内的规范路径或 HTTPS 链接） |
| 智能整理文件 | 按规则、内容和文件格式归类桌面文件，小屏提示「你有新的文件可以整理」 |
| 桌边伙伴 | 12 种动态表情、语音对话、拍照与录音回放（StackChan K151 固件） |
| 隐私边界 | 只发送用户确认过的片段（最多 32 行、8 KiB）；凭据不出现在页面、固件和日志里 |

## 二、视频演示

<p align="center">
  <img src="docs/readme/demo-pitch.gif" alt="LEEF 路演演示" width="85%" />
</p>

<p align="center">
  <a href="pitch/video/LEEF-Web全功能演示.mp4"><b>▶ Web 全功能演示（6 分钟 MP4）</b></a> ·
  <a href="pitch/video/LEEF-路演短片.mp4">路演短片（52 秒）</a>
</p>

## 三、Web 端交互与三维展示

线上体验：**https://kingkazmax.github.io/LEEF-JIKE-S1/** （源码在 [`web/`](web/)，纯静态 HTML，无需构建）

<p align="center">
  <img src="docs/readme/web/web-home.png" alt="Web 首页" width="90%" />
</p>

### 交互体验：理解文件 → 恢复情境 → 整理文件

<p align="center">
  <img src="docs/readme/web/web-experience.gif" alt="Web 交互体验" width="90%" />
</p>

### 三维展示：360° 拖动查看 LEEF 形象与硬件

<p align="center">
  <img src="docs/readme/web/web-3d.gif" alt="LEEF 3D 形象" width="49%" />
  <img src="docs/readme/screenshot-hardware-3d.png" alt="硬件 3D 视图" width="49%" />
</p>

入口：[`web/leef-3d.html`](web/leef-3d.html)（形象 360°）· [`web/hardware-3d.html`](web/hardware-3d.html)（硬件零件展开）· 模型 [`web/LEEF-Hardware-Matte.glb`](web/LEEF-Hardware-Matte.glb)

### 页面一览

<p align="center">
  <img src="docs/readme/frames/f1.jpg" width="49%" alt="一起来试试" />
  <img src="docs/readme/frames/f3.jpg" width="49%" alt="上次做到哪了" />
  <img src="docs/readme/frames/f4.jpg" width="49%" alt="工作情境" />
  <img src="docs/readme/frames/f5.jpg" width="49%" alt="智能整理" />
  <img src="docs/readme/frames/f6.jpg" width="49%" alt="一块小屏" />
  <img src="docs/readme/frames/f8.jpg" width="49%" alt="真实桌面" />
</p>

## 四、美术资产与表情包

### 12 种动态表情（固件同款）

<p align="center">
  <img src="docs/readme/art/emoji-grid.gif" alt="12 种动态表情" width="95%" />
</p>
<p align="center">
  <img src="docs/readme/art/emoji-grid.png" alt="表情名称" width="95%" />
</p>

### 角色、场景与硬件形象

<p align="center">
  <img src="docs/readme/art/art-sheet.png" alt="美术资产拼图" width="95%" />
</p>

全部美术资产按类别整理在 [`assets/art/`](assets/art/)：

| 类别 | 内容 | 数量 |
| --- | --- | --- |
| [emoji](assets/art/emoji/) | 12 个动态表情 GIF | 12 |
| [brand](assets/art/brand/) | 标志、字标、组合标、头像 | 4 |
| [characters](assets/art/characters/) | 智能体角色与小精灵 | 11 |
| [scenes](assets/art/scenes/) | 桌面场景、手持、壁纸、海报 | 5 |
| [icons](assets/art/icons/) | 文件 / 软件 / 整理流程图标 | 15 |
| [hardware](assets/art/hardware/) | 设备配色、机器人表情与侧视 | 7 |

## 五、烧录固件

固件源码与烧录镜像在 [`firmware/`](firmware/)：

| 目录 | 目标硬件 | 内容 |
| --- | --- | --- |
| [`firmware/stackchan/`](firmware/stackchan/) | M5Stack StackChan K151（ESP32-S3，16 MB Flash） | PlatformIO 工程 `src/`、镜像 `release/camera-dialogue/LEEF-StackChan-K151.bin`（含 SHA256SUMS）、一键烧录脚本 `deploy.py`、12 种表情 `release/portraits/`、与 Web 联动的 `workbench/` |
| [`firmware/mosaico/`](firmware/mosaico/) | 乐鑫 ESP-Mosaico 触屏板 | 长按左键 / 轻点屏幕 / 「Hi，乐鑫」唤醒三种语音方式，经 Mac → 语音服务 → 板载扬声器 |

```sh
cd firmware/stackchan
uv run --offline --no-project --with esptool==5.7.0 python deploy.py flash --release camera-dialogue
```

烧录脚本会先校验镜像 SHA-256、识别 Flash 并完整备份原固件，再写入、回读校验。详细接线和验收步骤见 [`firmware/stackchan/README.md`](firmware/stackchan/README.md)。

## 六、硬件结构

<p align="center">
  <img src="hardware/cad/v1-assembly/assembly-preview.png" alt="整机装配预览" width="80%" />
</p>

| 目录 | 内容 |
| --- | --- |
| [`hardware/cad/v1-assembly/`](hardware/cad/v1-assembly/) | 整机审核装配（Blender / FBX）、卡扣优化与校验数据 |
| [`hardware/cad/v0-snap-fit/`](hardware/cad/v0-snap-fit/) | 前后壳、卡扣、左右键帽与试片 |
| [`hardware/cad/diagnostics/`](hardware/cad/diagnostics/) | 卡扣 T 头宽度诊断件 |

## 七、桌面端与系统架构

<p align="center">
  <img src="docs/readme/architecture.svg" alt="系统架构" width="95%" />
</p>

```mermaid
flowchart LR
  A[选中样本文件] --> B[只读预览 ≤32 行]
  B --> C[在线提取 task/progress/next_step]
  C --> D{行号引证校验}
  D --> E[桌边小屏显示前情]
  E --> F[[ESP 物理键确认]]
  F --> G[Windows 宿主受控恢复资源]
```

Windows 桌面端说明见 [`desktop/`](desktop/)：[接入说明](desktop/README.md) · [USB 协议](desktop/usb-protocol.md) · [Windows 打包](desktop/windows-package.md) · [台架验收](desktop/bench.md)

## 八、项目汇报与海报

[📄 下载项目汇报 PDF（27 页）](pitch/slides/Motech-LEEF：桌面文件智能管理助手.pdf)

<details open>
<summary><b>汇报全部 27 页（点击收起）</b></summary>

<p align="center">
<img src="docs/readme/slides/s-01.jpg" width="49%" alt="第 1 页" />
<img src="docs/readme/slides/s-02.jpg" width="49%" alt="第 2 页" />
<img src="docs/readme/slides/s-03.jpg" width="49%" alt="第 3 页" />
<img src="docs/readme/slides/s-04.jpg" width="49%" alt="第 4 页" />
<img src="docs/readme/slides/s-05.jpg" width="49%" alt="第 5 页" />
<img src="docs/readme/slides/s-06.jpg" width="49%" alt="第 6 页" />
<img src="docs/readme/slides/s-07.jpg" width="49%" alt="第 7 页" />
<img src="docs/readme/slides/s-08.jpg" width="49%" alt="第 8 页" />
<img src="docs/readme/slides/s-09.jpg" width="49%" alt="第 9 页" />
<img src="docs/readme/slides/s-10.jpg" width="49%" alt="第 10 页" />
<img src="docs/readme/slides/s-11.jpg" width="49%" alt="第 11 页" />
<img src="docs/readme/slides/s-12.jpg" width="49%" alt="第 12 页" />
<img src="docs/readme/slides/s-13.jpg" width="49%" alt="第 13 页" />
<img src="docs/readme/slides/s-14.jpg" width="49%" alt="第 14 页" />
<img src="docs/readme/slides/s-15.jpg" width="49%" alt="第 15 页" />
<img src="docs/readme/slides/s-16.jpg" width="49%" alt="第 16 页" />
<img src="docs/readme/slides/s-17.jpg" width="49%" alt="第 17 页" />
<img src="docs/readme/slides/s-18.jpg" width="49%" alt="第 18 页" />
<img src="docs/readme/slides/s-19.jpg" width="49%" alt="第 19 页" />
<img src="docs/readme/slides/s-20.jpg" width="49%" alt="第 20 页" />
<img src="docs/readme/slides/s-21.jpg" width="49%" alt="第 21 页" />
<img src="docs/readme/slides/s-22.jpg" width="49%" alt="第 22 页" />
<img src="docs/readme/slides/s-23.jpg" width="49%" alt="第 23 页" />
<img src="docs/readme/slides/s-24.jpg" width="49%" alt="第 24 页" />
<img src="docs/readme/slides/s-25.jpg" width="49%" alt="第 25 页" />
<img src="docs/readme/slides/s-26.jpg" width="49%" alt="第 26 页" />
<img src="docs/readme/slides/s-27.jpg" width="49%" alt="第 27 页" />
</p>
</details>

### A1 路演海报 & 易拉宝

<table>
<tr>
<td align="center" width="50%"><img src="docs/readme/poster-a1-1.png" alt="A1 产品路演展板" /><br/><b>A1 产品路演展板</b>（594 × 841 mm）<br/><a href="pitch/poster/LEEF%20·%20A1%20产品路演展板（594%20×%20841%20mm）.pdf">下载 PDF</a></td>
<td align="center" width="50%"><img src="docs/readme/rollup.png" alt="易拉宝" /><br/><b>易拉宝</b>（800 × 2000 mm）<br/><a href="pitch/poster/易拉宝｜800%20×%202000%20mm%20·%20可视版面.pdf">下载 PDF</a></td>
</tr>
</table>

路演脚本：[`pitch/scripts/DEMO.md`](pitch/scripts/DEMO.md) · [`pitch/scripts/ROADSHOW.md`](pitch/scripts/ROADSHOW.md)

### 大文件资产包（GitHub Release）

| 文件 | 大小 | 下载 |
| --- | --- | --- |
| 研究与赛前汇报 PDF | 130 MB | [LEEF-Research-Briefing.pdf](https://github.com/KINGKAZMAX/LEEF-JIKE-S1/releases/download/s1-assets/LEEF-Research-Briefing.pdf) |
| 路演循环视频 | 45 MB | [LEEF-Roadshow-Loop.mp4](https://github.com/KINGKAZMAX/LEEF-JIKE-S1/releases/download/s1-assets/LEEF-Roadshow-Loop.mp4) |
| Windows x64 桌面包 | 113 MB | [LEEF-Windows-x64-20261205.zip](https://github.com/KINGKAZMAX/LEEF-JIKE-S1/releases/download/s1-assets/LEEF-Windows-x64-20261205.zip) |
| V84 网站完整包 | 121 MB | [LEEF-V84-Website.zip](https://github.com/KINGKAZMAX/LEEF-JIKE-S1/releases/download/s1-assets/LEEF-V84-Website.zip) |

全部资产：[Releases · s1-assets](https://github.com/KINGKAZMAX/LEEF-JIKE-S1/releases/tag/s1-assets)

## 九、仓库结构

| 类别 | 目录 | 内容 |
| --- | --- | --- |
| 🌐 前端 | [`web/`](web/) | 静态网站、交互原型、三维展示（GitHub Pages 部署源） |
| | [`cloudflare/`](cloudflare/) | Cloudflare Workers 部署配置与语音/视频接口 |
| 🔌 烧录固件 | [`firmware/stackchan/`](firmware/stackchan/) | M5Stack StackChan K151：源码、镜像、烧录脚本、表情 |
| | [`firmware/mosaico/`](firmware/mosaico/) | ESP-Mosaico：触屏语音桥接、`leef_avatar` 固件、USB 补丁 |
| 🧱 硬件结构 | [`hardware/cad/`](hardware/cad/) | v0 卡扣、v1 整机装配、诊断件 |
| 🖥 桌面端 | [`desktop/`](desktop/) | Windows 工作台源码、USB 协议、打包与台架验收 |
| 🎨 美术资产 | [`assets/art/`](assets/art/) | 表情包、品牌、角色、场景、图标、硬件形象 |
| | [`assets/source/`](assets/source/) | 原始素材压缩包与 SHA256 |
| 🎤 路演 | [`pitch/slides/`](pitch/slides/) | 项目汇报 PDF |
| | [`pitch/poster/`](pitch/poster/) | A1 展板、易拉宝 |
| | [`pitch/video/`](pitch/video/) | Web 全功能演示、路演短片 |
| | [`pitch/scripts/`](pitch/scripts/) | 路演脚本、提交清单、证据与检查点 |
| 📚 文档 | [`docs/`](docs/) | 赛程规则、交付运营、产品、设计、硬件计划；`docs/readme/` 为本页素材 |
| 📦 大文件 | [Release s1-assets](https://github.com/KINGKAZMAX/LEEF-JIKE-S1/releases/tag/s1-assets) | 研究汇报 PDF、路演循环视频、Windows 包、V84 网站包 |

## 十、快速开始

```sh
# 本地预览 Web
python3 -m http.server 8765 --bind 127.0.0.1 --directory web
# 打开 http://127.0.0.1:8765/
```


### Windows 工作台源码

在装有 Python 3 的 Windows 上，从仓库根目录运行：

```powershell
py -3 desktop/windows/frontend/desktop/launch.pyw
```

桌面窗口使用 Edge 或 Chrome。追加 `--serve` 可以只启动工作台的本地服务，终端会打印访问地址。`desktop/fixtures/` 提供情境检索的合成样本。

### ESP-Mosaico 固件与语音桥接源码

- `firmware/mosaico/leef_avatar/` 是 `leef_avatar` 固件项目，目标为 ESP32-S31，需要配套的 ESP-Mosaico SDK 与 ESP-IDF 环境。 公开源码中的中文字库由构建者配置，请将具备使用授权的字体放入固件项目的 `components/app_hello/ui/fonts/simhei.ttf`。
- `firmware/mosaico/firmware/` 包含语音 USB 桥接补丁。持有对应的 Windows 原始交付包时，可用 `python3 firmware/mosaico/prepare.py <目标目录> --archive <原始交付包>` 准备构建工作区。
- Windows 实机联动使用初始化好的 ESP-Iris 环境及 `desktop/windows/leef-mosaico/` 工作区。Mac 语音桥接从环境变量 `MOSS_API_KEY` 或终端安全输入读取凭据。

各目录的第三方代码与字库保留原有版权及许可证标记。

## 十一、实现状态

| 模块 | 状态 |
| --- | --- |
| Web 产品站、交互演示、三维展示 | ✅ 可在线体验（演示数据） |
| StackChan K151 固件（表情、语音、拍照、Web 联动） | ✅ 镜像与烧录脚本已就绪 |
| ESP-Mosaico 触屏语音 | ✅ 源码就绪 |
| 外壳与卡扣结构 | ✅ 已打样试配 |
| Windows 实机启动、在线前情提取、按键后真实恢复资源、本地任务持久化 | ⏳ 待台架验收 |

## 致谢

感谢同济大学济客松 S1 主办方、志愿者与评委，以及乐鑫、M5Stack 提供的开发资料。

## License

待定。在许可证确定前保留所有权利。
