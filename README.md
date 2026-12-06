# Motech-LEEF：桌面文件智能管理助手

LEEF 是济客松 S1「类脑记忆与个人智能终端」方向的参赛项目。它把相关文件、任务线索和操作入口组织成工作情境，帮助用户在任务中断后找回前情、检索资料并恢复工作。网页包含情境捕获、自动命名、智能打标和文件整理等交互原型。Windows 工作台支持通过 ESP-Iris 与 ESP-Mosaico 通信。

## 体验 Web 原型

从仓库根目录运行以下命令，然后在浏览器打开 `http://127.0.0.1:8765/`。工作台直达 `/prototype.html`，硬件 3D 预览为 `/leef-3d.html`。原型使用演示样本。

```sh
python3 -m http.server 8765 --bind 127.0.0.1 --directory web
```

## Windows 工作台

在装有 Python 3 的 Windows 上，从仓库根目录运行：

```powershell
py -3 desktop/windows/frontend/desktop/launch.pyw
```

桌面窗口使用 Edge 或 Chrome。追加 `--serve` 可以只启动工作台的本地服务，终端会打印访问地址。`desktop/fixtures/` 提供情境检索的合成样本。

## ESP-Mosaico 硬件联动

- `hardware/mosaico/leef_avatar/` 是 `leef_avatar` 固件项目，目标为 ESP32-S31，需要配套的 ESP-Mosaico SDK 与 ESP-IDF 环境。 公开源码中的中文字库由构建者配置，请将具备使用授权的字体放入固件项目的 `components/app_hello/ui/fonts/simhei.ttf`。
- `hardware/mosaico/firmware/` 包含语音 USB 桥接补丁。持有对应的 Windows 原始交付包时，可用 `python3 hardware/mosaico/prepare.py <目标目录> --archive <原始交付包>` 准备构建工作区。
- Windows 实机联动使用初始化好的 ESP-Iris 环境及 `desktop/windows/leef-mosaico/` 工作区。Mac 语音桥接从环境变量 `MOSS_API_KEY` 或终端安全输入读取凭据。

各目录的第三方代码与字库保留原有版权及许可证标记。
