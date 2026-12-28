# 更新记录 / Changelog

## 0.3.0 — 2026-12-28 大更新

这是安全修正11之后的一次大更新，主要在性能、初始模板、自动模式和浏览器覆盖范围。安装包：`EnvAlign-Setup-v0.3.0.exe`（大小和 SHA-256 见该 Release 的 `SHA256SUMS.txt`；本地自签证书，非公共受信任签名）。

### 中文

- **启动、预览和界面更快**：首屏先读主题和必需数据，模板分批并发读取；预览只读新旧模板覆盖到的项目，真正应用前仍重新读取完整备份；管理员状态查询并发缓存；预览期间按钮显示正在读取。当前步骤的耗时直接显示，已完成/未开始计时折叠。安装时可选择用 Windows 去重/无损压缩（`compact.exe /EXE:XPRESS8K`）缩小运行时占用。
- **初始模板**：首次读取当前状态作为模板，也可以在“管理初始模板”里用空白新建、以某份为蓝本、用此刻状态覆盖、改名、复制、删除和选用。模板可指定时区/区域格式、语言列表、环境变量、四个浏览器的界面语言、网页首选语言和 WebRTC 项；旧模板、旧备份仍可用。空白模板没有指定的项默认沿用还原时的值，想恢复对齐前原值要明确选择。
- **默认自动模式、可切手动**：点过一次“启动”后，出口变为另一个匹配的内置地区时，自动按当前模板和强度重新对齐并复测；同地区换 IP 只复测。可选手动模式，出口变化只提示、不自动改。未确认的出口/无匹配地区不会乱改；关闭浏览器开关只停未来写入，手动还原仍可找回首份原值。
- **Chrome、Edge、Firefox、Brave 四款浏览器**：每款都支持界面语言、网页首选语言、WebRTC 的 IP 处理策略；各自有独立开关（默认开）、可逐浏览器/逐项还原。旧 Chrome/Edge 六槽备份继续可恢复；Chrome/Edge 新的网页语言与 WebRTC 改为当前浏览器识别的政策键（旧键不再新写）。Brave 网页语言采用用户可选的 `ForcedLanguages`，界面语言单独备份；Firefox 采用 `Preferences` 的默认值和 Mozilla WebRTC 偏好，缺界面语言包时跳过该项并提示。已有策略冲突默认保留原值，可由用户选择下次启动时替换（绑定原文件/值哈希），单项强制还原需确认且先备份。
- **还原修复**：补上 WebRTC/现代 Chromium 策略和浏览器原值的独立事务与故障恢复；按实际接管范围还原；修复还原后多留日语键盘预加载项、多语言手写/拼写标志读回串项、初始失败回滚误判等。
- **已知限制**：WebRTC 对齐会阻止非代理 UDP，只有直连、没有中转服务器的音视频通话可能接不通（本机 Firefox、Brave 实测默认能通、开启后无中转不通；真实会议服务未测）。Firefox 缺目标语言包时菜单仍为原语言，网页语言和 WebRTC 仍可继续。安装包尚未在本版上做全新安装/覆盖升级/卸载的完整实测。

### English

- **Faster startup, previews and UI**: first paint reads only the theme and necessary data; templates are read in small concurrent batches; preview reads only authorities covered by the old/new templates, while real apply still captures a complete fresh backup; admin-status probes are concurrent and cached. The active step's elapsed time stays visible while finished/pending timers collapse. The installer can optionally compress the runtime using Windows lossless compression.
- **Initial-state templates**: the app captures the current state on first use; you can also create a blank template, copy a base, overwrite with the current state, rename, duplicate, delete and select one. Templates cover timezone/regional format, language list, environment variables, and UI language, preferred web language and WebRTC for all four browsers. Old templates and backups keep working. Blank templates default unspecified fields to their value at restore time; restoring original pre-alignment values is an explicit choice.
- **Automatic by default, manual available**: after Start has been clicked, a change to a different supported egress region re-aligns with the current template/strength and rechecks automatically; an IP change in the same region only rechecks. Manual mode reports egress changes without changing settings. Unconfirmed egress or unsupported regions never cause a guessed change. Turning a browser switch off only stops future writes; manual restore can still recover the first original value.
- **Chrome, Edge, Firefox and Brave**: each supports interface language, preferred web language and WebRTC IP handling, with an independent switch (on by default), per-browser and per-item restore. Legacy Chrome/Edge six-slot backups still restore. New Chromium web-language/WebRTC settings use the modern policy keys. Brave web language uses the opt-in `ForcedLanguages` list with separate UI-language backup. Firefox uses default `Preferences` values and Mozilla's WebRTC preferences; a missing UI language pack skips only that item with an explanation. Existing policy conflicts are kept by default; the user may authorize replacement for a later start (bound to the original file/value hash). Forced single-item restore requires confirmation and backs up the current value first.
- **Restore fixes**: independent transactions/recovery for modern Chromium policies and browser originals; restore only the items actually managed. Fixes include the leftover Japanese keyboard preload after restore and incorrectly shared handwriting/spellcheck flags between languages.
- **Known limitation**: WebRTC alignment blocks non-proxied UDP. Direct-only audio/video calls without a relay server may fail (local Firefox and Brave tests connected by default and did not connect after alignment without a relay; real meeting services were not tested). When Firefox lacks the target UI language pack, the menu language is skipped with a notice while web language and WebRTC continue. This build's installer itself has not yet had a full clean-install / upgrade / uninstall test.

发布说明：`docs/release-notes-v0.3.0.md`。

## 0.2.0-rc.2-env11 — 2026-12-27 安全修正11

这一版修好“切日本启动失败”，并保证还原到带前导 0 的中文日常状态（A）也成功。安装包：`环境特征对齐器_安全修正版11.exe`，SHA-256：`A5BF42D369B68489ABC9531AD86D70BFC16B031D66F00275D65AE8289114E293`（25,972,056 字节）。

### 中文

- **切日本失败的原因不是写入失败**：选“自定义 → 日本”保留中文并追加日语时，`Set-WinUserLanguageList` 实际写进去了，但 Windows 回读把 `ja-JP` 规范成中性标签 **`ja`**。旧校验 `sameLanguage()` 只归一了中文（`zh-CN → zh-Hans-CN`），认为 `ja ≠ ja-JP`，抛出 `Readback did not match user_languages`，把已经成功的写入连同前面四步全部回滚，界面只显示“没有改成功，设置已全部退回”。
- **语言等价与增删都认 Windows 的 `ja`**：把 `ja` 和 `ja-JP` 当作同一种语言；追加前“是否已有”、写后 `languageEnsureSatisfied`、状态/预览比较都一致。传给 PowerShell 的查找、移除别名也同时包含 `ja-JP` 和 `ja`，所以成功后能正常切到别处，不会因为 `ja` 没被移除而卡住，也不会重复添加。
- **还原 A 状态时做二次导入兜底**：A 的带前导 0 时间格式（`HH:mm` / `HH:mm:ss`）、四个 `User Profile\Show*` 开关、额外的 `zh-Hans` 语言档案和键盘 `Preload` 条目，第一遍写完可能被 Windows 按当前输入习惯改写。等待不稳定时，在不再次调用 `Set-Culture` 的前提下，把完整快照（国际设置 + 键盘布局）再导入一次并重新确认。带前导 0 的时间格式和其余可见设置能保持为 A；Windows 过一会儿仍会自行清理 `ShowCasing`/`ShowShiftLock` 等旧输入习惯位及兼容的 `zh-Hans` 档案，这几项不长期保留，但不影响补零格式和正常使用。
- **读回要连续稳定 2 秒，偶发不稳会重试**：只连续两次快速读到目标可能正好落在 Windows 延迟改写之前（不到两秒就会变）。现在要连续至少 2 秒都等于目标才算写完；目标语言名也走同样的等待，不再一次读回旧名称就误判失败。若一轮仍不稳定，会重新设置并确认一次（整份快照先按原流程做局部/完整修补）。
- **验证**：回归测试增至 8 项（日语中性标签、写后校验、移除别名、原有防污染 6 项）全部通过；最终版本在真实 Windows 上连续两轮实测 `A → 目标日本（语言列表实际出现 zh-Hans-CN + ja，culture=ja-JP，Home=122）→ 切回中国（只剩 zh-Hans-CN）→ 还原 A（时间 HH:mm / HH:mm:ss，国家中国，culture=zh-CN）` 全程成功，真实软件状态仍是 daily / healthy。

### English

Security Revision 11 (2026-12-27) fixes starting a Japan switch and makes restoring the earlier Chinese daily state A reliable.

- **Japan start failed in the readback check, not the write**: Windows stores and returns the requested `ja-JP` user language as the neutral tag `ja`. The old `sameLanguage()` only normalized Chinese tags, so `ja ≠ ja-JP` raised `Readback did not match user_languages` and rolled back every step.
- Language equivalence, the “already present” check, post-write verification, previews and PowerShell removal aliases now all treat `ja` and `ja-JP` as the same language. Switching away removes the neutral tag, and it is not duplicated.
- When a first write of snapshot A is not stable (Windows may normalize some profile fields), a second full import — without another `Set-Culture` — runs and is polled again. The visible A settings, including `HH:mm` / `HH:mm:ss`, persist; Windows later still clears `ShowCasing`/`ShowShiftLock`-style legacy input flags and the compatibility `zh-Hans` profile, which do not affect the padded time format or normal use.
- Readback must now stay equal for at least two continuous seconds; two quick reads could fall just before Windows' delayed rewrite. Target language names use the same wait, and one whole write attempt is retried if it never becomes stable (with the existing partial/full repair for snapshots).
- Eight regression tests pass; two consecutive real-Windows runs of `A → Japan (actual tags zh-Hans-CN + ja, culture ja-JP, Home 122) → China (only zh-Hans-CN) → restore A (HH:mm / HH:mm:ss, China, zh-CN)` both succeeded and the real software state stayed daily / healthy.

## 0.2.0-rc.2-env10 — 2026-12-27 安全修正10

这一版修复“点继续恢复后一直提示区域格式还没恢复”的问题。安装包：`环境特征对齐器_安全修正版10.exe`，SHA-256：`302EB68B2DB4BE0EE9A2701CAA56559769D1DC7062E4A7DAD28D0DE63ED13F4D`（25,975,856 字节）。

### 中文

- **为什么一直卡在“区域格式”**：切换地区时，写出“区域名称/语言”后 Windows 可能提前连带把区域格式换掉。以前某一步失败回滚时，还没轮到写入的“区域格式”只会被标成已退回，实际被连带改掉的格式没有退回。之后再开启会把“日语格式 + 国家/地区仍是中国”的中间状态记成日常备份；还原时旧代码又按格式语言把国家/地区强制设成日本，Windows 随即把 Geo 改回日本，跟备份里的中国对不上，读回校验便永远失败，点多少次“继续恢复”都没用。
- **失败回滚把连带改动的区域格式也退回**：开启失败进行补偿时，对所有尚未写入的计划步骤先核对实际值；实际值已被前面的写入连带改掉，就恢复成事务前的原值，并把计划步骤标为已补偿。完全退回后不再留下需要再点“继续恢复”的半截事务。
- **“继续恢复”会补齐旧版留下的半截回滚**：恢复 protect 事务时，planned 步骤若实际值已偏离就按原值补回；旧版误标成 compensated、但实际并未退回的步骤也会再核对并补回。单次写入暂时失败时，再点一次恢复可重试。
- **整份区域格式快照按快照自己的国家/地区还原**：`HKCU\Control Panel\International\Geo\Nation` 是 Windows 的 HomeLocation GeoId；写整份快照时按它调用 `Set-WinHomeLocation`，不再从语言名反推。合法的“外语格式 + 原来的国家/地区”也能原样还原；只指定目标语言名时仍按原有地区映射。
- **开启后的 20 秒后台补记不再干扰还原**：只有这次开启仍是当前状态（状态修订号未变、没有进行中的事务、不是待恢复状态、仍是同一快照）时才更新 `applied-culture.json`。开始还原后，旧定时器不会再拿还原写出的值覆盖刚开启时的记录。
- **诊断包显示实际版本**：软件版本从陈旧的“安全修正7 / 2026-12-23”改为“安全修正10 / 2026-12-27”；桌面启动器日志、安装包和程序显示同步使用安全修正10。
- **验证**：新增 6 项回归测试，覆盖快照 Geo 解析、旧版半截回滚复现与修复、继续恢复重试、失败回滚实际退回以及延迟补记防护，全部通过；并在 Windows 上实测本机现场恢复。

### English

Security Revision 10 (2026-12-27) fixes a restore that remained stuck on “regional format” forever after repeated **Continue recovery** attempts.

- A failed region change could leave Windows' regional format changed by the earlier locale/language write while its journal step was still `planned`. The old compensation only marked that step as returned. A later backup could therefore store a mixed state (for example Japanese formats with China as country/region), and restoring it forced Japan from the format name; Windows rewrote Geo, so the exact readback check could never pass.
- Failed protect transactions now verify every untouched planned step against its original value and revert it if Windows changed it indirectly; the transaction is then fully compensated.
- Protect recovery also repairs half-completed rollbacks left by older versions and retries an interrupted repair. Whole-culture snapshots now set `Set-WinHomeLocation` from the snapshot's own `International\Geo\Nation` rather than guessing from the format language. A target culture name still uses the existing region mapping.
- The delayed 20-second `applied-culture` refresh now runs only if the successful protect still has the same state revision, no active transaction, healthy state, and the same snapshot. It can no longer overwrite the record while or after a restore starts.
- Diagnostic bundles, the launcher log, and the installer now identify this build as Security Revision 10 (2026-12-27). Six new regression tests cover the root cause, legacy-journal repair, retry, rollback, and the delayed-write guard; the bundled installer was also exercised on Windows.

## 0.2.0-rc.2-env9 — 2026-12-24 补充更新

版本号仍是「安全修正9」。以下是本版补充更新。

### 中文

- **自动检测不滚动，用户操作优先**：自动检测（打开软件、启动/还原成功后）的结果出来不再自动滚到下方，状态条、地区、模板保持可见；只有用户点“重新检测”（含托盘菜单）才滚到结果。自动检测还没完成时点“启动 / 还原日常配置 / 继续恢复”会立即接管，不再被“正在检测”挡回；旧检测的晚到结果会被丢弃，操作成功后仍自动重新检测。
- **修复慢机还原后区域格式回弹**：开启后 20 秒在后台补记一次 `applied-culture`（只在同一快照仍生效时）。慢机 Windows 晚到的区域格式写入不会再被还原逻辑误认成“你中途改的”，也不拖慢当前操作。
- **多语言还原保留每语言拼写检查**：`Get-WinUserLanguageList` 合并读回时，`Spellchecking` 改为从 `HKCU\Software\Microsoft\Spelling\Spellers\Disabled\<languageTag>` 读取（1=关、0=开），不再把第一门语言的开关套到所有语言上。
- **其它修正**：托盘首次提示的已读标记写进 `list.json` 的 `trayTipSeen`（换 WebView2 数据目录也不会重复弹）；隐私说明补上“打开软件会自动检测一次（查询 IP 与 DNS）”；节点体检和“用浏览器打开”改由普通权限的 `explorer.exe` 打开，避免浏览器继承管理员权限；`BUILDING.md` 补上嵌入管理员 manifest 和签名两步，并加入 `EnvAlign-admin.manifest`。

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
- **检测读取去重与提速**：每次检测只读一次 LocaleName 并共享（原来 locale、一致性、区域格式各跑一次 reg），LANG/LC_ALL 并行读取，删除重复 helper/import。安装包也从 25,973,520 缩到 25,975,392 字节。
- **打开窗口也自动检测**：首次加载地区选项和状态后自动检测一次（用已经载入的用户地区，不用先点“重新检测”）。之后每次成功启动/还原/继续恢复仍自动再测；失败/回滚不测。
- **DNS 检测更可靠、文案更准确**：DNS 解析与 ipwho.is 归属地查询各自失败后重试一次；两者不再混成同一句错误。DNS 失败会明确说“查不到 IP：DNS 解析失败或超时，已重试”；已解析到 IP 但归属地服务异常时，会显示解析到的 IP 和“归属地服务暂时不可达”。已用强制 ipwho.is 失败测试：`unread=true`、score 0、不扣分。
- **默认以管理员权限启动**：`EnvAlign.exe` 的 manifest 现在是 `requireAdministrator`，双击快捷方式/开始菜单/程序本身都会由 Windows 弹 UAC 确认，点“是”后运行，不用再右键“以管理员身份运行”。UAC 的确认不能由程序绕过，也不建议在 Windows 设置里关掉它。
- **最小化到托盘**：点窗口的最小化按钮会把窗口缩到右下角托盘（不管“点 ×”的设置如何）；托盘图标左键点击恢复原来的窗口（显示、取消最小化并聚焦），右键菜单有“现在：状态 / 启动（用默认模板）/ 还原日常配置 / 重新检测 / 打开窗口 / 完全关闭”。已实测最小化→隐藏、左键→恢复、右键→菜单，以及菜单“重新检测”和“打开窗口”可用。
- **让“最小化到托盘”变得容易发现**：状态栏后台开关旁常驻提示“最小化 → 右下角托盘 · 左键图标恢复”，升级后首次打开还会出现一次绿色小提示（点最小化或双击底部任务栏图标都会到托盘；左键蓝盾图标恢复）。“还没有还原”的关窗确认弹窗新增“留在后台（缩到托盘）”选项，并说明设置照常有效，不用先去翻开关。
- **签名状态不变**：预览安装包仍是本地自签证书（`EnvAlign Local Code Signing`），不是公共受信任签名；SignPath Foundation 的免费代码签名申请已提交，正在等待结果。
- 安装包：`EnvAlign-Setup-v0.2.0-rc.2-env9.exe`，SHA-256：`8161C9ED01CF1846A9EA7820067B05614DF2B04112977DF45D63CDED4F968547`

### English

- **Automatic detection no longer scrolls; user actions go first**: automatic detection (on app open, and after a successful start/restore/recover) still updates the results, but no longer scrolls the page away from the status bar, target region and templates. Only an explicit “Check again” (button or tray menu) scrolls to the result. Clicking Start / Restore / Recover while an automatic check is still running now takes over immediately instead of being refused with “checking”; late results from the old check are discarded, and the normal automatic recheck still runs after a successful operation.
- **Fixed culture format reverting on slow PCs**: 20 seconds after a successful start, the app re-records `applied-culture` in the background (only if the same snapshot is still active). A late Windows culture write is no longer mistaken for “you changed it mid-way”, and the operation is not slowed down.
- **Per-language spellchecking survives restore**: when `Get-WinUserLanguageList` returns a merged tag, `Spellchecking` is now read from `HKCU\Software\Microsoft\Spelling\Spellers\Disabled\<languageTag>` (1 = off, 0 = on) instead of copying the first language's switch to every language.
- **Other fixes**: the one-time tray hint's seen flag is persisted as `trayTipSeen` in `list.json` (so a different WebView2 data folder does not show it again); the privacy notes now state that opening the app runs an automatic detection (IP and DNS queries); the node check and “Open in browser” now use the non-elevated `explorer.exe` so the browser does not inherit administrator rights; `BUILDING.md` now includes the administrator-manifest embedding and signing steps, plus `EnvAlign-admin.manifest`.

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
- **Detection I/O deduplication and speed**: LocaleName is read once per detection and shared (previously locale, consistency and regional-format each ran a separate reg query); LANG/LC_ALL reads are parallel; duplicate helpers/imports were removed. The installer also shrank from 25,973,520 to 25,975,392 bytes.
- **Automatic detection when the window opens**: once the region options and status have loaded, EnvAlign automatically runs a detection (using the loaded user region; no initial click needed). Every successful start/restore/recover still rechecks automatically; failures/rollbacks do not.
- **More reliable DNS detection with precise messages**: DNS lookup and the ipwho.is geo lookup now each retry once on failure, and their errors are no longer merged into one misleading sentence. A DNS failure says the IP could not be resolved after a retry; if the IP was resolved but the geo service is unavailable, the IP and that distinct reason are shown. Injected ipwho.is failure test: `unread=true`, zero score, no deduction.
- **Requests administrator by default**: the `EnvAlign.exe` manifest now uses `requireAdministrator`, so double-clicking the shortcut, Start menu entry or executable asks Windows for UAC confirmation and then starts elevated. No more right-click → Run as administrator. The UAC confirmation cannot be bypassed by the app, and turning UAC off in Windows settings is not recommended.
- **Minimize to tray**: clicking the window's minimize button now hides the window to the notification-area tray (regardless of the close-button setting). Left-clicking the tray icon restores the window (show, unminimize, focus). Its right-click menu has “current state / Start (default template) / Restore daily settings / Check again / Open window / Quit completely”. Tested with real mouse input: minimize hides to tray, left-click restores, right-click opens the menu, and the Check again / Open window items work.
- **Make “minimize to tray” discoverable**: a persistent hint beside the background switch says “Minimize → tray at bottom right · left-click the icon to restore”; the first launch after upgrading also shows a one-time green toast (minimize or double-click the taskbar icon to go to tray; left-click the blue shield to restore). The “not restored yet” close dialog now has a “Stay in background (minimize to tray)” choice and explains settings stay active, without hunting for the switch.
- **Signing status unchanged**: the preview installer is still signed with a local self-signed certificate (`EnvAlign Local Code Signing`), not a publicly trusted signature. The grant application to SignPath Foundation has been submitted and is pending.
- Installer: `EnvAlign-Setup-v0.2.0-rc.2-env9.exe`, SHA-256: `8161C9ED01CF1846A9EA7820067B05614DF2B04112977DF45D63CDED4F968547`
