<div align="center">

<img src="docs/readme/cover.png" alt="LEEF cover" width="100%" />

# LEEF-桌面文件智能管理助手

**指向文件，接上上次工作。**

桌边文件助手 · 2026 同济大学济客松 S1 参赛作品

[![Status](https://img.shields.io/badge/status-Hackathon%20S1-2f6f4f)](docs/competition/official-rules.md)
[![Platform](https://img.shields.io/badge/platform-Windows%20x64%20%7C%20ESP32-3a5f8f)](#硬件)
[![Web](https://img.shields.io/badge/web-static%20HTML-555)](#快速开始)
[![License](https://img.shields.io/badge/license-TBD-lightgrey)](#license)

**[在线体验 Live Demo](https://kingkazmax.github.io/LEEF-JIKE-S1/)** · [演示视频](docs/media/LEEF-Web全功能演示.mp4) · [English](README.en.md) · [路演脚本](pitch/DEMO.md) · [赛程与规则](docs/competition/official-rules.md)

</div>

---

## 目录

- [简介](#简介)
- [演示](#演示)
- [核心功能](#核心功能)
- [截图](#截图)
- [系统架构](#系统架构)
- [仓库结构](#仓库结构)
- [快速开始](#快速开始)
- [硬件](#硬件)
- [路演材料](#路演材料)
- [验收状态与路线图](#验收状态与路线图)
- [致谢](#致谢)
- [License](#license)

## 演示

<p align="center">
  <img src="docs/readme/demo-pitch.gif" alt="LEEF 产品演示" width="80%" />
</p>

<p align="center">
  <a href="docs/media/LEEF-Web全功能演示.mp4"><b>▶ 观看完整 Web 全功能演示视频（6 分钟，MP4）</b></a> ·
  <a href="pitch/video/9aa5567f39f198c54323e5d4fdea56bb.mp4">路演短片（52 秒）</a> ·
  <a href="https://kingkazmax.github.io/LEEF-JIKE-S1/">在线体验网站</a>
</p>

## 简介

做研究或设计的人经常在多个项目间切换。被一场会议打断两小时后，文件、网页和聊天记录散落各处，重新找齐上次的资料要花不少点击。

LEEF 是一台桌边工作情境记忆终端，对应济客松 S1 第二方向「类脑记忆与个人智能终端」。用户指向一份文件，LEEF 读出这份工作的前情（任务、进度、下一步），在桌边显示上次关联的资源；用户按下实体键确认后，电脑恢复这些资料。

赛时目标是先验证一条可重现的闭环：

```
明确选中样本文件 → 提取带行号引证的前情 → 物理键确认 → 恢复预先批准的资源
```

## 核心功能

| 能力 | 说明 |
| --- | --- |
| 前情提取 | 从用户明确选中的样本中提取 `task`、`progress`、`next_step` 三项，每项附来源行号与逐字引文。无依据时显示「证据不足」。 |
| 行号引证校验 | 每条结论的 `quote` 必须逐字出现在本次发送片段的对应 `line` 中，三项都通过校验并经人工复核后才保存。 |
| 物理键确认 | 恢复动作绑定到单一已识别设备、任务、勾选清单和当前会话，只接受新鲜的确认键事件。取消、换任务、断连或重启都会撤销授权。 |
| 受控资源恢复 | 只打开白名单中准确的规范路径或完整 HTTPS URL。符号链接、Windows 联接点与目录越界一律视为授权失败。模型、页面消息和板端输入都不能提供要打开的路径。 |
| 隐私边界 | 发送前预览，仅发送用户确认的连续带行号片段（最多 32 行、8 KiB）。API 凭据由 Windows 宿主进程读取，不出现在页面、固件、进程参数、日志或打包归档中。 |
| 本地任务关联 | 在本地应用数据中原子保存任务 ID、样本哈希、行号、模型与调用时间、校验结果和资源 ID，重启后可检索，每次恢复重新确认。 |
| 失败与回放 | API 失败时显示网络、认证、额度或校验状态。先前核查过的结果只能明确标为「回放」并附原调用时间。 |

> 以上为桌面端设计契约（见 `codex/leef-s1-desktop` 分支 `desktop/README.md`）。Windows 实机启动、ESP 联动、在线前情提取和按键后的资源恢复均**待台架验收**。

## 截图

### 一起来试试：指向文件，桌边小屏同步工作情境

<p align="center">
  <img src="docs/readme/frames/f1.jpg" width="49%" alt="试用：指向文件" />
  <img src="docs/readme/frames/f2.jpg" width="49%" alt="试用：打开文件夹" />
</p>

### 上次做到哪了？内容、任务和历史记录随手可查

<p align="center">
  <img src="docs/readme/frames/f3.jpg" width="49%" alt="上次做到哪了" />
  <img src="docs/readme/frames/f4.jpg" width="49%" alt="工作情境与文件属性" />
</p>

### 智能整理桌面文件，一块小屏就在手边

<p align="center">
  <img src="docs/readme/frames/f5.jpg" width="49%" alt="智能整理" />
  <img src="docs/readme/frames/f6.jpg" width="49%" alt="待整理文件小屏" />
</p>

### 可选的 LEEF 形象与真实桌面场景

<p align="center">
  <img src="docs/readme/frames/f7.jpg" width="49%" alt="形象选择" />
  <img src="docs/readme/frames/f8.jpg" width="49%" alt="真实桌面场景" />
</p>

### 网站、交互原型、硬件 3D 与 A1 展板

<p align="center">
  <img src="docs/readme/screenshot-home.png" alt="Web 首页" width="49%" />
  <img src="docs/readme/screenshot-demo.png" alt="浏览器产品演示" width="49%" />
</p>
<p align="center">
  <img src="docs/readme/screenshot-hardware-3d.png" alt="硬件 3D" width="49%" />
  <img src="docs/readme/poster.png" alt="A1 展板" width="49%" />
</p>

<p align="center">
  <img src="docs/readme/architecture.svg" alt="LEEF 架构图" width="90%" />
</p>

> Web 演示使用样例数据，未连接真实文件系统、AI 服务或实体硬件。

## 系统架构

```mermaid
flowchart LR
    U[用户选择样本文件] --> P[桌面宿主<br/>预览 ≤32 行 / 8 KiB]
    P -->|用户同意| API[在线模型 API]
    API -->|task / progress / next_step<br/>+ line + quote| V[引证校验]
    V -->|通过并人工复核| S[(本地任务关联)]
    S --> W[V64 工作台<br/>Edge / Chrome]
    W <-->|POST /__leef_hardware| H[Windows 宿主 Python]
    H <-->|Iris RPC over USB CDC| E[ESP-Mosaico 板<br/>屏幕 + 左右键]
    E -->|确认键事件| H
    H -->|白名单校验| R[打开批准的文件 / URL]
```

| 层 | 组成 | 关键约束 |
| --- | --- | --- |
| 浏览器工作台 | `prototype.html`（V64）+ `hardware-link.js` | 轮询本地 `POST /__leef_hardware`，ACK 已消费的按键序号 |
| Windows 宿主 | 随包 CPython 3.10.6 x64，`launch.pyw` | 只监听 `127.0.0.1`，端口 8547，备用 8546 |
| 设备辅助进程 | `mosaico.py leef-screen-link` | 经 Iris 网关转发 LEEF 服务 `0x4C45`，协议 v1 |
| 板端固件 | `leef_avatar 1.0.0`，目标 ESP32-S31 | TinyUSB CDC；按键码 4/5/6/7 为左右短按与长按，长按阈值 550 ms |

协议细节见 `codex/leef-s1-desktop` 分支的 `desktop/usb-protocol.md`。

## 仓库结构

| 路径 | 内容 |
| --- | --- |
| `web/` | V64 静态网站、浏览器产品演示（样例数据）、可交互硬件 3D，以及历代设计版本 |
| `hardware/cad/v0-snap-fit/` | 原版前后壳、内藏卡扣、左右键帽和装配试片的 STL，以及打印与装配说明 |
| `hardware/cad/diagnostics/` | T 槽宽头松动诊断件（+0.10 / +0.20 mm）及 ForgeCAD 参数源 |
| `docs/competition/` | 官方赛程、评分与提交要求 |
| `docs/operations/` | 赛时协作分工与验收 |
| `docs/product/` | 产品、Web 与桌面 App 审查记录 |
| `docs/hardware/` | ESP 台架与卡扣迭代计划 |
| `docs/design/` | Figma 参赛副本与 A1 展板说明 |
| `pitch/` | 游园会与路演脚本、A1 展板 PDF、产品视频 |
| `assets/` | 原始附件压缩包与 `SHA256SUMS` |

工作分支：

| 分支 | 内容 |
| --- | --- |
| `codex/leef-s1-desktop` | Windows 桌面端契约、USB 协议、台架验收用例、合成样本 `fixtures/` |
| `codex/leef-s1-hardware` | 固件契约、`v1-assembly` 结构评审模型与卡扣校验 |
| `codex/leef-s1-web*` | Web 迭代（公网 V84 由 Web 工作线单独发布） |
| `pre-event-baseline`（tag） | 赛前导入的资产基线 |

## 快速开始

### Web 本地预览

无需构建，从仓库根目录运行：

```bash
python3 -m http.server 8765 --bind 127.0.0.1 --directory web
```

然后打开 <http://127.0.0.1:8765/>。主要入口为 `index.html`、`prototype.html` 和 `hardware-3d.html`。

### Windows 桌面包

Windows 基线为 `LEEF-Windows-x64-20261205.zip`（约 113 MiB，未纳入仓库，SHA-256 见 `desktop/windows-package.md`）。

1. 在 Windows x64 本地可写目录整包解压，保留 `LEEF/` 目录结构。
2. 接上已装 1.0.0 固件的 ESP-Mosaico 板和可传数据的 USB 线，关闭占用同一端口的工具。
3. 双击 `LEEF/Start LEEF.cmd`。脚本使用随包 Python 准备 Iris 环境，再用 Edge 或 Chrome 以应用窗口打开工作台。
4. 排查问题时可在解压目录运行 `& '.\Start LEEF.cmd' --serve`，只启动本地服务并在终端查看状态。

> 包的静态检查在 macOS 上完成，Windows 启动与实板联动**待台架验收**。

## 硬件

- **主控**：乐鑫 ESP-Mosaico（包内板卡项目目标为 ESP32-S31），屏幕显示前情，左右两颗实体键分别用于确认和文件/取消。
- **外壳**：前后壳通过内藏 ABS 卡扣扣合。外形边界框约 62.5 × 97.9 × 9.5 mm（前壳），键帽 18 × 18 mm。
- **卡扣迭代**：后试片 T 槽宽头仓宽 3.93 mm，原版卡扣宽头 3.47 mm，名义余量 0.46 mm。针对横向松动提供 +0.10 / +0.20 mm 两档诊断件，状态为待打印。实际咬合、回弹和拉脱力**待台架验收**。

参考：[硬件与卡扣迭代计划](docs/hardware/plan.md) · [诊断件说明](hardware/cad/diagnostics/README.md) · [原版打印与装配](hardware/cad/v0-snap-fit/打印与装配.md)

## 路演材料

| 材料 | 路径 |
| --- | --- |
| 游园会与 3 分钟路演脚本 | [pitch/DEMO.md](pitch/DEMO.md) |
| A1 路演展板（594 × 841 mm） | [pitch/poster/LEEF-JIKE-S1-A1.pdf](pitch/poster/LEEF-JIKE-S1-A1.pdf) |
| 产品视频（约 52 秒，1280 × 720） | [pitch/video/](pitch/video/) |
| Figma 参赛副本 | [docs/design/figma.md](docs/design/figma.md) |

## 验收状态与路线图

| 项目 | 状态 |
| --- | --- |
| Web 静态站点与浏览器演示（样例数据） | 可本地运行 |
| 在线 API 连通性（固定虚构样本） | 已验证调用可达，准确率待统一任务集复测 |
| Windows 包静态核验（结构、运行时、哈希） | 已在 macOS 完成 |
| Windows 实机启动与回归（W01–W05） | 待台架验收 |
| USB、板屏与按键联动（H01–H04） | 待台架验收 |
| 前情提取与引证校验（C 系列） | 待台架验收 |
| 物理键确认后的受控资源恢复 | 待台架验收 |
| 卡扣诊断件打印与装配 | 待打印 |

下一步：

- 完成一条「实体键 → 桌面真实恢复」的台架闭环，并保留无剪辑录像。
- 用统一任务集比较候选模型的准确率、错误关联率与延迟。
- 做 5 位目标用户的方向性对照试验，记录恢复耗时、窗口切换次数与误打开次数。
- 按诊断件结果迭代卡扣，补齐整机底座、PCB 与屏模组资料。
- 拆分首页与原型页的大体积资源，修复移动端横向溢出。

## 致谢

感谢同济大学济客松 S1 主办方、志愿者和评委提供的场地、打印设备与指导，以及乐鑫 ESP-Mosaico 的开发资料。

## License

待定。在许可证确定前，保留所有权利。
