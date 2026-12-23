# 偏差评分说明（2026-12-24 重设）

**偏差分是本机可见信号的加权提示，不是网站通过率、访问成功率或“被判为异常”的概率。** 它只回答：相对于你选的目标地区，这组本地设置还有多少项不一致、有多严重。**0 分才表示没有发现偏差**；低分不等于“已经对齐”，网站上还有 IP 信誉、行为、账号等很多本工具看不到的因素。它也不是官方标准，公开资料里没有一套被普遍认可的固定权重。

## 怎么算

只统计真正参与比较的信号，权重和严重度相乘后求和，再除以这些被统计信号的权重总和：

```
偏差分 = round( Σ(weight × severity) / Σ(weight) × 100 )
```

`informational: true` 的项目（系统字体、代理环境、Windows 区域格式、UTC 偏移）**不计分、不进分母**：

- **系统字体**：字体列表会提高设备指纹唯一性，但在中文 Windows 上发现中文字体不能说明所在地不对。
- **代理环境**：只是看有没有设置代理环境变量；未设置或已设置本身都不能判好坏。
- **Windows 区域格式 / UTC 偏移**：和 `Intl Locale` / 系统时区来自同一份数据或同一个派生结果，重复计分只会放大同一个判断。它们仍显示出来供你核对。
- **BASE_URL 域名、DNS** 不同：只有确实命中“敏感中转域名”或异常 DNS 时才扣分；正常/未设置是 0。

### 权重（v2）

| 信号 | 权重 | 不匹配时的严重度 | 理由 |
|---|---:|---:|---|
| 系统时区 | 20 | 1 | 与 IP 地理时区是经典的空间矛盾；但即使对上，也不代表网站会信任。 |
| LANG 语言环境变量 | 8 | 1 | 主要影响命令行/部分软件；**不是 Windows 界面语言**，所以降权并改名。 |
| Intl Locale | 12 | 1 | 语言/区域偏好的直接证据；单项不合并不等于故意伪装，不能给太高。 |
| 信号一致性 | 20 | 1 处矛盾 = 0.5；≥2 处 = 1 | 时区、Locale 与 IP 国家互相矛盾比任何单项偏好更有信息量。独立保留，因为“多项对不上”本身就是证据。 |
| 浏览器策略 | 18 | 异常槽位数 / 6 | Chrome/Edge 的 Accept-Language、界面语言和 WebRTC 防泄漏直接改变网页看到的东西；WebRTC 处理不好还能绕过代理暴露 IP。 |
| DNS 配置 | 4 | 疑似污染/假地址 = 0.75；其余 = 0 | 只在异常时提示，正常不扣分。 |
| BASE_URL 域名 | 3 | 命中敏感中转域名 = 1 | 是安全提醒，不是地理位置不一致；占比很小。 |
| 数据中心 IP | 25 | 1 | 应用顶部已明确说明：IP 的质量可能比环境特征更关键。 |
| 多源不一致 | 25 | 1 | 多个情报源对同一个 IP 的判断互相矛盾，是独立的不确定信号。 |

严重度是 0–1 的“参与程度”，不是统计概率。只有被检测到、且不是 informational 的项目才计入分母。

## 和旧版相比改了什么

- **去重**：旧版 `Intl Locale` 与 `Windows 区域格式` 都读同一个 `HKCU\Control Panel\International\LocaleName`，却分别按 6 和 4 的权重各扣一次；`UTC 偏移`也只是时区的派生值。新版三项都标为参考，不参与计分。
- **信息项不稀释分母**：旧版字体(10)、代理环境(6) 永远贡献 0，却占 111 的权重。新版 `informational` 不进分母。
- **改成完整严重度**：时区/LANG/Locale 明确不一致从 0.5 改成 1。之前“全部错”的 daily 状态也只有 47/100，看起来只是“一般偏差”；新版是 92/100，才像“明显/严重不一致”。
- **浏览器策略从 5 升到 18**：WebRTC 泄漏和 Accept-Language 是浏览器最直接暴露给网页的面，旧的 5 分偏低。
- **语言标签更准确**：“系统语言”改为 **LANG 语言环境变量**，避免把环境变量误当成 Windows 的界面语言。
- **界面写明**：低分不等于对齐；0 分才表示没有发现偏差。

旧版 API 还有一个 `status`（supported/possibly_supported/restricted）访问预测字段，界面从未使用、依据不足，v2 已一并移除。

本机真实状态实测（Windows、出口 IP 为美国 LA 的普通 ISP）：daily（日常中文默认、目标是美国太平洋）= **92/100，严重偏差**；只开“标准”（只改时区、环境变量、浏览器策略）= **26/100，一般偏差**（还剩 Locale 12 和一致性 10）；开“深度”后 = **0/100**。旧版分别是 47 / 12 / 0。

## 资料依据（只作为判断方向，不是现成公式）

- [FP-Inconsistent: Measurement and Analysis of Fingerprint Inconsistencies in Evasive Bot Traffic (IMC 2025)](https://doi.org/10.1145/3730567.3732919)：把 IP 位置、时区、语言等在同一请求里互相冲突列为“空间不一致”，并发现这类不一致能提高对规避型机器人的检测；它没有给出一套通用的百分比权重。
- [Browser Fingerprinting: A survey（Laperdrix 等）](https://arxiv.org/abs/1905.01051)：综述了浏览器指纹属性。字体等属性独特，适合说明“唯一性”，但不能用来断言地理位置；时区/语言的熵相对低，更多是作为交叉一致性的线索。
- [MDN: Navigator.languages](https://developer.mozilla.org/en-US/docs/Web/API/Navigator/languages)、[Accept-Language](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Accept-Language)：浏览器偏好语言会反映到请求头；隐私模式等情况下可能只给出一部分语言，不能拿语言单独当强证据。
- [MDN: Intl.DateTimeFormat.resolvedOptions()](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Intl/DateTimeFormat/resolvedOptions)：`timeZone` 默认来自运行时本地时区。
- [W3C WebRTC: Revealing IP addresses](https://w3c.github.io/webrtc-pc/#revealing-ip-addresses)：ICE 候选可能暴露（本地/公网）IP 与位置线索，所以 WebRTC 策略值得较高权重。
- [Microsoft Edge: OS regional settings](https://learn.microsoft.com/en-us/microsoft-edge/web-platform/os-regional-settings)：说明 OS 的语言/区域偏好会影响 Accept-Language 等网页可见信息。

**后续怎么改**：任何权重都只是在没有全网统一证据时的工程判断。后续应在本机记录分数和真实状态、收集误报/漏报反馈再调整；不要把这 100 分宣传成“通过率”。固定数字集中写在 `最终打包代码/core/chunk-ZQINTBLD.js` 的对应 plugin 里，改动要同时更新本说明。
