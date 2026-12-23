# 构建说明

## 重要前提

这是一个“最终运行代码快照”。上游最初发布的是 TypeScript，后来大量功能和界面修复直接改在打包后的可读 JS 上；**`上游源码/src` 的 TypeScript 没有同步全部改动**。因此重建本版本时要特别注意：

- 行为以 `最终打包代码/core` 和 `最终打包代码/assets/gui` 为准。
- 不要只拿 `上游源码/src` 重新编译后当作本版本。
- `最终打包代码/installer.iss` 是第 9 版实际使用的打包脚本，路径按构建目录调整。

## 目录对应

- `最终打包代码/` → 覆盖到 payload：`core/`、`assets/`、`bin/`、`LICENSE.txt`、`installer.iss`。
- `上游源码/src-tauri/` → Windows 启动器（Tauri）源码，修改过的版本在这里。
- `上游源码/` 的其余文件 → 上游 v0.2.0-rc.2 参考源码。
- `变更/` → 历史改动补丁。

## 构建步骤（本项目使用的环境）

1. 准备 Windows 10/11 x64 和 Visual Studio 2022 Build Tools（MSVC）。
2. 用 Rust 1.93.0 (`x86_64-pc-windows-msvc`) 编译启动器（先加载 `vcvars64`）：
   ```powershell
   cargo build --release --locked --manifest-path 上游源码/src-tauri/Cargo.toml
   ```
   产物改名为 `EnvAlign.exe`，放进 payload 根目录。
3. 准备运行时：官方 Node.js v24.18.1 的 `node.exe`（放进 `payload/runtime/node.exe`；本源码快照未带这个二进制）。同时需要 `payload/native/envalign-native-helper.exe` 等发布 payload 里已有的二进制资源。
4. 把 `最终打包代码/` 里的 `core/`、`assets/`、`bin/` 覆盖到 `payload/` 中。`core/files.json` 是扫描自检用的 SHA-256 清单；改动任何 payload 文件后必须按实际内容重新生成它。
5. 在构建目录放好 `payload/` 和 `installer.iss`，用 Inno Setup 6.7.4 或更新的 6.x 执行：
   ```powershell
   ISCC.exe installer.iss
   ```
   输出在 `output/`。安装器脚本里的输出名、版本说明和路径请按实际发布改。
6. 运行程序检查：窗口能打开、“重新检测”正常，并在命令行运行 `envalign scan`，应报告“软件文件完好”。

## 现状限制

- 这份仓库是 Windows 桌面版的源码快照，不是完整的一键可重现 CI；第三方运行时/原生辅助程序的获取和构建流程还在整理。
- 在把它交给 SignPath 审核之前，需要补齐公开的、可重复的 CI 构建步骤和全部构建输入的来源/校验值。
- 无 Android 版；只用 Shizuku 的手机版尚未开发。

## 校验

发布安装包的 SHA-256 会和 GitHub Release 一起给出。源码文件清单在 `最终打包代码/core/files.json`。
