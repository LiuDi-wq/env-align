# 更新记录 / Changelog

## 0.2.0-rc.2-env9 — 2026-12-24 补充更新

版本号仍是「安全修正9」。以下是本版补充更新。

### 中文

- **节点体检新增 IP 质量提醒**：面板顶部明确说明，网站一般先看 IP 的区域、网络类型和信誉，再看时区、语言等环境特征；IP 不行，环境特征对得再齐也不保证有用；“好 IP”没有统一标准，要看用途，不能只凭一家分数下“干净/安全”的结论。
- **四份提示词统一增加前提**：复制 ipinfo.io、Scamalytics、BrowserLeaks 或合并提示词时，开头都会要求 AI 按用途分析：是否匹配地区、是否普通宽带或移动网络、有没有机房/代理 VPN/Tor/黑名单标记、风险分与共享和历史记录、IPv4/IPv6/DNS 是否一致、稳不稳定；缺数据就写“没查到”，分清报告事实和推断。
- **反馈弹窗增加 GitHub Issues 引导**：说明本页表单不会自动上传；给出 `github.com/LiuDi-wq/env-align/issues` → New issue 的步骤；写明 GitHub 是公开的、先搜重、附 Windows 和软件版本、隐私与未检查诊断包的提醒。可展开看 5 条步骤，并新增「复制问 AI 的话」「复制 Issues 地址」按钮。
- **「复制问 AI 的话」**：会把已填写的反馈字段一起带上，并要求 AI 给出简短中文标题和正文、缺信息先问、不要编造、公开前提醒打码隐私。
- **仓库新增 Issue 模板**：`.github/ISSUE_TEMPLATE/bug_report.md`（遇到问题）和 `feature_request.md`（有个想法）；中英文 README 更新了参与说明。
- **修复启动前校验**：给 native helper 签名后，`native/envalign-native-helper.exe.sha256` 还留着签名前的旧摘要，启动前检查报“Native helper digest mismatch”。已更新该 sidecar 和 `core/files.json`，并实际点“启动”验证：现在会正常弹出首次备份确认框，不再报错。
- **修复自建模板“语言列表”启动失败（内核）**：Windows 的 `Get-WinUserLanguageList` 在同时存在中文和英文时，会把两项读成一条带空格的合并标签（“zh-Hans-CN en-US”），导致写后读回校验误判、全部回滚。现在遇到这种系统读回异常时，按 `HKCU\Control Panel\International\User Profile\Languages` 及输入法子键重建正确的语言列表；追加语言也改用 `New-WinUserLanguageList` 对象。已实测管理员权限下自定义模板启动成功、无回滚，随后还原回 daily/healthy。
- **新增未管理员提醒**：`/api/status` 检测当前进程是否以管理员身份运行；不是的话，状态条下方显示红边横幅“未以管理员身份运行：对齐不会生效。”并提示关闭后右键快捷方式选“以管理员身份运行”。已实测普通权限启动会显示警告；管理员上下文返回 true、普通权限返回 false。
- **提速：区域格式切换不再盲等 20 秒**：写入区域格式快照后改为轮询读回，直到与目标快照连续两次一致就提前继续（最多等 20 秒兜底）；开启后记录 applied-culture 也不再固定等待（实测立即读到的快照与等待 20 秒后逐字节相同）。本机实测：daily→深度 30.66→11.38 秒，深度→标准约 29→15.37 秒，daily→自定义“惯用”约 11.95 秒；各路径都成功还原回 daily/healthy。读回安全校验没有放宽。
- **切换完成后自动检测**：启动、还原或继续恢复成功后（包括部分浏览器策略降级的成功）自动重新检测一次，不用再手动点“重新检测”；失败或回滚的操作不会自动检测。旧结果提示会被清掉，检测完成后分数直接更新。
- **偏差评分 v2（权重与依据见 [评分说明](SCORING.md)）**：只统计能说明不一致的信号。字体、代理环境以及与时区/Locale 同源的 Windows 区域格式、UTC 偏移改为 0 权重的参考项，不再稀释或重复计分；时区/LANG/Locale 的明确不匹配按满严重度计；浏览器策略权重从 5 提到 18；`系统语言` 改名为 `语言环境变量`。本机实测 daily **92**（严重）、只开标准后 **26**（一般偏差，仍未对齐）、深度后 **0**；旧版分别是 47 / 12 / 0。界面写明：偏差分不是网站通过率，0 分才表示没有发现偏差。另删除了旧 API 里没有依据的访问状态字段 `status`（supported/possibly_supported/restricted）。
- **检测读取去重与提速**：每次检测只读一次 LocaleName 并共享（原来 locale、一致性、区域格式各跑一次 reg），LANG/LC_ALL 并行读取，删除重复 helper/import。安装包也从 25,973,520 缩到 25,972,544 字节。
- **打开窗口也自动检测**：首次加载地区选项和状态后自动检测一次（用已经载入的用户地区，不用先点“重新检测”）。之后每次成功启动/还原/继续恢复仍自动再测；失败/回滚不测。
- **签名状态不变**：预览安装包仍是本地自签证书（`EnvAlign Local Code Signing`），不是公共受信任签名；SignPath Foundation 的免费代码签名申请已提交，正在等待结果。
- 安装包：`EnvAlign-Setup-v0.2.0-rc.2-env9.exe`，SHA-256：`D3AD32DA501ECF0CB1218A66C0C308CD9B595A426F1D6DB74B218B17E536C12C`

### English

The version number is still **Security Revision 9**. These are the supplementary updates for this build.

- **IP-quality reminder in the node check**: the top of the panel now says that sites usually consider the IP's region, network type and reputation before timezone, language and other environment traits. If the IP is poor, aligning the other traits may still not help. There is no universal “good IP”; it depends on the use case, and one score does not prove “clean” or “safe”.
- **Shared premise for all four prompts**: copying the ipinfo.io, Scamalytics, BrowserLeaks or combined prompt now starts with a request to explain, for the user's purpose, region match, residential/mobile vs. hosting/proxy VPN/Tor/blocklist, risk score, sharing and history, IPv4/IPv6/DNS consistency and stability. Missing data must be called “not found”; distinguish reported facts from inference.
- **GitHub Issues guidance in the feedback dialog**: the dialog now states that this form is not uploaded automatically; it gives steps for `github.com/LiuDi-wq/env-align/issues` → New issue, says GitHub issues are public, suggests searching first, including Windows and app versions, and warns about privacy and unreviewed diagnostic packages. It has an expandable five-step guide plus **Copy a prompt for AI** and **Copy Issues URL** buttons.
- **Copy a prompt for AI** includes the user's filled feedback fields and asks the AI to produce a short Chinese title and body, ask for missing information, avoid inventing facts, and remind the user to redact private data before posting.
- **New repository issue templates**: `.github/ISSUE_TEMPLATE/bug_report.md` and `feature_request.md`; the Chinese and English README participation sections were updated.
- **Fixed the preflight digest check**: after signing the native helper, its separate `native/envalign-native-helper.exe.sha256` sidecar still held the pre-signing digest, so the preflight check reported a "Native helper digest mismatch". The sidecar and `core/files.json` were updated. Verified by actually clicking Start: the normal first-backup confirmation dialog now appears, without the error.
- **Fixed custom-template language-list start failure (core)**: when both Chinese and English are present, Windows' `Get-WinUserLanguageList` can read them as a single space-joined tag (“zh-Hans-CN en-US”), causing the post-write readback check to reject the write and roll everything back. When this malformed system readback is seen, the app now rebuilds the correct list from `HKCU\Control Panel\International\User Profile\Languages` and the input-method subkeys; adding a language also uses `New-WinUserLanguageList` objects. Verified with an elevated custom-template start that succeeds without rollback, followed by a restore to daily/healthy.
- **Added an admin-rights warning**: `/api/status` now reports whether the process is elevated. When it is not, a red-bordered banner below the status bar says that alignment will not take effect and tells the user to close the window and right-click the shortcut, then choose Run as administrator. Verified the warning on non-elevated startup; the check returns true in an elevated context and false in a normal one.
- **Faster culture switching: no more blind 20-second wait**: after writing a culture snapshot the app now polls the readback and continues as soon as it matches the target twice in a row (still capped at 20 seconds as a fallback); recording applied-culture after a start also skips the fixed wait (immediate and post-20s snapshots were byte-for-byte identical in testing). Measured on this machine: daily→deep 30.66→11.38s, deep→standard about 29→15.37s, daily→custom “惯用” about 11.95s; every path restored to daily/healthy successfully. The readback safety checks were not relaxed.
- **Automatic detection after a switch**: after a successful start, restore or recover (including a partially degraded success), the GUI automatically runs detection again without clicking the button. Failed or rolled-back operations are not auto-checked. The stale-result note is cleared and the score updates when detection finishes.
- **Deviation scoring v2 (weights and evidence: [SCORING.md](SCORING.md), Chinese)**: only signals that can show a mismatch are scored. Fonts, proxy environment, and the duplicate/derived Windows regional-format and UTC-offset readings are now zero-weight references instead of diluting or double-counting the score. A clear timezone/LANG/Locale mismatch counts at full severity; browser policy weight rises from 5 to 18; “system language” is renamed to “LANG language environment variable”. Measured: daily **92** (critical), standard only **26** (medium; still not aligned), deep **0**; the previous build scored 47 / 12 / 0. The UI now says this is not a website pass rate and only 0 means no deviation was found. The old, unsupported access-status field `status` (supported/possibly_supported/restricted) was removed from the API.
- **Detection I/O deduplication and speed**: LocaleName is read once per detection and shared (previously locale, consistency and regional-format each ran a separate reg query); LANG/LC_ALL reads are parallel; duplicate helpers/imports were removed. The installer also shrank from 25,973,520 to 25,972,544 bytes.
- **Automatic detection when the window opens**: once the region options and status have loaded, EnvAlign automatically runs a detection (using the loaded user region; no initial click needed). Every successful start/restore/recover still rechecks automatically; failures/rollbacks do not.
- **Signing status unchanged**: the preview installer is still signed with a local self-signed certificate (`EnvAlign Local Code Signing`), not a publicly trusted signature. The grant application to SignPath Foundation has been submitted and is pending.
- Installer: `EnvAlign-Setup-v0.2.0-rc.2-env9.exe`, SHA-256: `D3AD32DA501ECF0CB1218A66C0C308CD9B595A426F1D6DB74B218B17E536C12C`
