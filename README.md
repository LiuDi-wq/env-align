# 环境特征对齐器（EnvAlign）

[English](README.en.md) · [更新记录](CHANGELOG.md) · [评分说明](SCORING.md)

**把 Windows 的“地区环境”说清楚、改对齐、还能还原。** EnvAlign 检查时区、语言、区域格式、浏览器策略和出口 IP 是否与目标地区一致；按需逐项对齐，之后可以还原原来的设置。

<p align="center">
  <img src="docs/screenshots/main-wide-light-dark.png" alt="EnvAlign 主界面：亮色与暗色主题" width="1000">
</p>
<p align="center"><sub>界面预览（样图）：亮色 / 暗色主题。</sub></p>

它不是 VPN：不提供、不切换也不修改代理或出口 IP；只检查和调整 Windows 里的环境特征。仅支持 Windows 10/11 x64。

> **先看这里**：这个工具会修改 Windows 的用户设置。第一次启动前请阅读界面里的提示并保留备份。请先确认使用它是否符合你要访问的服务的规定；用它掩盖所在地可能违反服务条款。

## 三件事

- **检查**：对照 15 个内置地区范式，逐项显示时区、语言、区域格式、浏览器策略和出口 IP 的匹配情况，给出偏差分（不是网站通过率）。
- **对齐**：按标准 / 深度 / 自定义模板选择要改的项目；改前自动备份，浏览器策略只对 Chrome、Edge 生效。
- **还原**：一键“还原日常配置”；支持继续恢复、复查，以及导出一份可读的对齐结果报告。

## 界面

<p align="center">
  <img src="docs/screenshots/full-page-light-dark.png" alt="EnvAlign 完整界面：亮色与暗色主题" width="780">
</p>
<p align="center"><sub>完整界面预览（样图）：上方亮色，下方暗色。实际界面文字以当前版本为准。</sub></p>

## 功能

- 15 个内置地区范式：中国、日本、新加坡、英国、6 个美国时区、澳大利亚东部、加拿大东部、德国、法国。
- “自动”目标地区：按当前出口 IP 的国家和时区精确匹配；不会猜测不认识的地区。
- 标准、深度和自定义模板：时区、环境变量、浏览器策略、语言列表、区域格式。
- 修改前自动备份；支持“继续恢复”；还原后复查。
- 查看差异评分、逐项检测结果，并导出可读的对齐结果报告。
- 最小化到托盘：左键点托盘图标恢复窗口，右键菜单可启动、还原、重新检测、打开窗口或完全关闭。
- 每次启动或还原成功后会自动重新检测一次（失败/回滚不测）；偏差分是加权提示、不是网站通过率，权重与依据见 [评分说明](SCORING.md)。
- “节点体检（外部网站）”：推荐 ipinfo.io、Scamalytics、BrowserLeaks 三个网站，附可复制的 AI 提示词；不抓取网页、不自动上传。
- 节点体检会先提醒：IP 的归属、类型和信誉通常比时区、语言等环境特征更关键；四份提示词都要求 AI 按用途解释“好 IP”的标准和数据缺口，不只看一家评分。
- 出口 IP 变化提醒：每约 30 秒检查一次出口 IP，变化时询问“切换 / 保持”；不自动改设置。
- 本地诊断包与问题反馈说明（不自动上传；导出前请自己检查内容）。反馈弹窗里有 GitHub Issues 引导、可展开步骤和“复制问 AI 的话”，仓库也提供“遇到问题 / 有个想法”的 Issue 模板。
- 只对 Chrome 和 Edge 写入浏览器策略。其他浏览器不在覆盖范围内。
- 未以管理员身份运行时，状态条下方会提醒“对齐不会生效”，并告诉你怎么以管理员身份重新打开。
- 默认以管理员权限启动：双击程序或快捷方式会弹 Windows UAC 确认，点“是”即可，不用再右键“以管理员身份运行”。

## 下载

请在 GitHub Releases 下载带版本号的安装包，并核对同步发布的 SHA-256。

当前源码快照对应 0.2.0-rc.2 的修改版（安全修正10，2026-12-27）：安装包 SHA-256 为 `302EB68B2DB4BE0EE9A2701CAA56559769D1DC7062E4A7DAD28D0DE63ED13F4D`。

这一版安装包使用**本地自签证书**（发布者 `EnvAlign Local Code Signing`）。它只在本机安装信任证书后才被承认，**不是公共受信任签名**；其他电脑在安装公开证书之前仍会提示“未知发布者”。公开可信签名还在申请 SignPath Foundation。

## 源码结构

- `最终打包代码/`：**本版本实际运行的权威源码**（打包后的可读 JS 和 GUI/CSS）。
  - `core/`：核心逻辑、检测、备份/还原、诊断。
  - `assets/gui/`：界面。
  - `installer.iss`：Inno Setup 打包脚本。
- `上游源码/`：上游 v0.2.0-rc.2（MIT）的源码和改动历史。`含 src-tauri` 启动器源码。
- `变更/`：上游改动补丁。
- `BUILDING.md`：从源码到安装包的说明。
- `PRIVACY.md`：隐私政策。
- `CODE_SIGNING.md`：代码签名政策。

### 重要说明：上游 TypeScript 未完全同步

上游发布时只有 TypeScript 源码，后来大量的功能修复和界面改动是直接修改最终打包后的 JS 完成的。因此 `上游源码/src` 的 TypeScript **不包含本版本的全部行为**，不能用它单独重建本版本。复核或重建时请以 `最终打包代码/` 为准；详见 `BUILDING.md`。

## 构建

见 [BUILDING.md](BUILDING.md)。需要 Windows、Rust 1.93.0（带 MSVC 工具链）、Node v24.18.1 运行环境、Inno Setup 6.7.4 或更新版本。

## 隐私与联网

见 [PRIVACY.md](PRIVACY.md)。摘要：没有账号、没有遥测、不会上传你的数据。**打开软件会自动检测一次**：用系统 DNS 查 api.anthropic.com，并向 ipwho.is 和 ipinfo.io 查询出口 IP；软件开着时每约 30 秒也会查询出口 IP。这些服务能看到你的 IP / DNS 查询。点“节点体检”里的网站会打开默认浏览器；是否把报告发给 AI 完全由你决定。

## Code signing policy

**Free code signing provided by [SignPath.io](https://about.signpath.io), certificate by [SignPath Foundation](https://signpath.org).**

- 角色与人员：见 [CODE_SIGNING.md](CODE_SIGNING.md)
- 隐私政策：[PRIVACY.md](PRIVACY.md)
- 所有签名请求由发布批准者逐次手动批准；二进制由 CI 从本仓库源码构建。

## 许可证与来源

MIT License，见 [LICENSE.txt](LICENSE.txt)。本项目基于 CC-Fix v0.2.0-rc.2（MIT，Copyright (c) 2026 cc-fix contributors）修改而来，保留了原版权声明。与 Anthropic 或其他厂商无关联。

## 参与

欢迎 issue 和 pull request：到 [GitHub Issues](https://github.com/LiuDi-wq/env-align/issues/new/choose) 选“遇到问题”或“有个想法”。提交前请说明 Windows 版本和复现方法。不知道怎么写？把“做了什么 / 看到什么 / 期待什么 / 什么时候出现”大概填一下，再让 AI 帮你整理成 issue；发之前请打码隐私。安全问题请不要公开贴敏感日志，可先联系维护者。
