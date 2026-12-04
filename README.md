# LEEF｜济客松 S1

LEEF 是桌边文件助手。赛时先验证一条可重现的闭环，从明确选中的样本文件读出前情，由物理键确认，恢复相关工作资源。

## 从这里开始

- [官方赛程、评分与提交](docs/competition/official-rules.md)
- [赛时协作与验收](docs/operations/delivery.md)
- [产品、Web 和桌面 App 参考](docs/product/references-and-audit.md)
- [ESP 台架与卡扣迭代](docs/hardware/plan.md)
- [原版试片的可编辑卡扣诊断件](hardware/cad/diagnostics/README.md)
- [游园会、路演与问答脚本](pitch/DEMO.md)
- [Figma 参赛编辑副本与 A1 展板](docs/design/figma.md)

## 素材位置

| 目录 | 内容 |
| --- | --- |
| `web/` | V64 静态网站、浏览器产品演示与可交互硬件 3D |
| `hardware/cad/v0-snap-fit/` | 原装配说明、前后壳、卡扣、左右键帽和试片 |
| `hardware/cad/diagnostics/` | 仅改变卡扣 T 头宽度的参数源和两档试件 |
| `pitch/poster/`、`pitch/video/` | 收到的展板 PDF 与演示视频 |
| `assets/source/` | 两份原始压缩包 |
| `assets/SHA256SUMS` | 四份原始附件的 SHA-256 |

`pre-event-baseline` 指向导入的赛前资产。赛时改动以现场实测日志与独立提交为准。Web 源码无需构建，可从仓库根目录运行 `python3 -m http.server 8765 --bind 127.0.0.1 --directory web`，再打开 `http://127.0.0.1:8765/`。
