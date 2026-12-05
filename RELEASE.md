# LEEF V84 验收与发布记录

## 网站来源与入口

- 来源为 2026 年 12 月 5 日收到的 `LEEF-V84-Website.zip`，SHA-256 为 `6f4784862e3839bd804c176d13b2cfce3233cdae83280bea1f985fe743f27f37`。归档共 544 个文件，含 29 个 HTML、6 段 MP4 和 1 个 GLB。导入提交 `9713080` 保留逐字节一致的基线。此次更新从 `main` 的 `47d7229` 起步，旧版工作记录仍可在 `codex/leef-s1-web` 查阅。
- `index.html` 为官网。体验区提供嵌入原型和 `prototype.html?embed=1&v=figma-514&full=1&rev=82` 完整原型。硬件展示链接至 `hardware-3d.html`。实体设备、真实文件恢复的验证属于桌面端。网页提供样例文件及可操作的模拟样机。
- 归档首页、原型、3D 和此前 Cloudflare 公开站的核心页面逐字节一致。归档另外包含 27 个文件。当前 Cloudflare 站已发布本分支的布局和交互更新。[LEEF 官网](https://aileep.xinlise.workers.dev/)

## Windows x64 下载

- 收到的 `LEEF-Windows-x64-20261205.zip` 为 118,372,226 字节，SHA-256 为 `7e92046655007a6eb482f23a390b40a921aa04fdb5175889bb5b84a9355391a7`。5,179 个文件通过 ZIP 完整性校验，包内 PE 模块为 AMD64。它通过 `Start LEEF.cmd` 启动，内置工作台按 V64 样例及 ESP-Iris USB 协议配套。Windows 启动和实体按键联动待实机验收。
- 项目资料及 V84 归档均未提供已获准且可核验的公开下载地址，官网在体验区显示状态。替换下载状态时，先核对公开 HTTPS 地址可直达、文件大小、SHA-256 和目标架构。桌面端使用原便携交付件，V84 静态站使用自身资源。两份原 ZIP 留在输入目录，Windows ZIP 超出 Workers Static Assets 的单文件上限。[Cloudflare 静态资源限制](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/)

## 浏览器验收

12 月 5 日赛时段，Chromium 在本机静态服务验证。可从仓库根目录运行 `python3 -m http.server 8765 --bind 127.0.0.1 --directory web`，访问 `http://127.0.0.1:8765/`。

| 检查 | 结果 |
| --- | --- |
| 首页初始化 | V84 原包在 320、390 和 1440 px 均无旧版空节点监听报错。 |
| 窄屏与相对路径 | 原包首页在 320、390 px 的文档宽度均为 415 px。更新后首页、嵌入原型、完整原型与 3D 宽度等于视口。三种尺寸在本地子路径通过首页、原型跳转、3D 与 Windows 下载状态检查，资源留在该子路径，无 HTTP 4xx 或页面 JavaScript 异常。 |
| 按键与原型 | 320、390 px 各通过文件切换、样例对话、取消恢复、勾选后焦点保留和确认、切换文件夹废弃旧预览，以及模拟语音识别入口。3D 正面视图、展开及键盘复位通过。 |
| 影片与下载 | 首页影片读到 52.4 秒、1280 × 720。Windows 区显示下载地址待确认，网页模拟下载确认后显示 1 张图片。 |

## 发布范围

部署从核准的静态目录生成，包含已审查的网页及其实际依赖。仓库发布记录、原 ZIP、桌面运行时、固件与内部参考资料留在各自交付位置。Cloudflare 切换时使用已授权项目，核对 HTTPS、主要路径、手机网络和实际扫码，再更新展板入口。

### 2026 年 12 月 5 日上线

- Cloudflare Workers 项目 `aileep` 的正式流量已切至 `a7cbaff8-2928-4295-b3be-3b0c7e1ba5a8`。上一正式版本为 `314e1e21-856b-4f47-a868-1cd90a720c0d`。本次发布更新既有公开目录并加入中文字体样式，上传 20 个变更资源。
- Chromium 和 WebKit 覆盖 320–1920 px 的首页、完整原型、3D 和图鉴。工作台演示期间，电脑和样机的位置保持稳定。在 iPhone 视口的 WebKit 中实测播放和跳转影片，3D 模型通过视角切换和展开测试。
- 复用已审查的公开资源清单准备发布目录，将静态资源及 `_headers` 放在目录下的 `assets/`。从仓库根目录运行 `python3 cloudflare/prepare_media.py "$stage"`，根据该批 MP4 文件生成 Workers 配置和字节范围所需的文件大小。使用生成的 `wrangler.json` 上传版本并指定正式流量。
