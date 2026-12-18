# Web Color Meter — Windows 一键 WinUSB 驱动配置工具

基于开源库 [`libwdi`](https://github.com/pbatard/libwdi) 构建的轻量级原生 Windows GUI 工具，用于替代 Zadig，为 WebUSB 测色仪器一键绑定系统自带的 `WinUSB` 驱动。

## 功能特点
* **精确白名单保护**：仅识别并操作 Web Color Meter 支持的 16 款 WebUSB 测色仪（i1Pro 1/2/3、ColorMunki、SpyderX/X2/2024/3、DTP94、EX1 等），不会误触鼠标、键盘、U 盘或免驱的 WebHID 仪器（i1Display Pro）。
* **单台一键 / 多台默认全选**：
  * 仅检测到 1 台待配置仪器时，直接一键绑定；
  * 同时检测到多台待配置仪器时，列出设备并默认全选，可直接一键全绑，也可按需取消勾选不想切换驱动的仪器。
* **自动释放冲突服务**：安装前自动尝试停止 X-Rite 后台服务（`XRDManager`），避免接口占用。
* **零运行库依赖**：采用 MSVC `/MT` 静态编译，单文件 `.exe` 双击即用（内置 UAC 管理员清单）。

## 自动构建
推送改动到 `tools/winusb-installer/**` 或手动触发 `.github/workflows/build-winusb-tool.yml` 即可在 `windows-latest` 上自动编译并发布到 GitHub Releases（`winusb-latest`）。
