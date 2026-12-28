# EnvAlign (环境特征对齐器)

[中文说明](README.md) · [Changelog](CHANGELOG.md) · [Scoring notes](SCORING.md)

**Make Windows' regional environment clear, aligned, and reversible.** EnvAlign checks whether the time zone, language, regional format, browser policies, and egress IP match a target region. Apply only the items you choose, then restore your original settings later.

<p align="center">
  <img src="docs/screenshots/v0.3.0/main.png" alt="EnvAlign 0.3.0 main window (offline mock data)" width="900">
</p>
<p align="center"><sub>EnvAlign 0.3.0 main window (offline sample, mock data, no system changes).</sub></p>

It is **not a VPN**: it does not provide, switch, or change proxies or your egress IP; it only inspects and adjusts Windows environment features. Windows 10/11 x64 only.

> **Read first**: this tool changes Windows user settings. Read the warnings in the app before the first launch and keep a backup. Check whether using it complies with the services you access; using it to hide your location may violate their terms.

## What is new in 0.3.0 (2026-12-28)

- **A faster, clearer interface**: less waiting on first load and previews; the elapsed time of the active step stays visible while finished and pending timers are collapsed. The installer can optionally use Windows lossless compression on the runtime.
- **Initial-state templates**: the app reads the current state on first use; you can create a blank template, copy a base, overwrite with the current state, rename or delete one, and choose which initial state a restore uses. Old templates and backups remain usable.
- **Auto / manual modes**: auto is the default. After you have clicked Start once, if the egress region changes to another supported profile, it switches targets and rechecks automatically; an IP change within the same region only rechecks. In manual mode an egress change is only reported.
- **Four browsers, three items each**: Chrome, Edge, Firefox and Brave each get UI language, preferred web language, and WebRTC IP handling. Each browser has its own switch (on by default); you can restore one browser or one item and values changed later by the user are kept unless a confirmed force-restore is used.
- **Safer restore**: changes go through backup and transaction recovery; fixes include leaving behind a Japanese keyboard preload after restore and reading per-language handwriting flags incorrectly.

> **WebRTC note**: WebRTC alignment blocks non-proxied UDP. Direct-only calls without a relay server may fail (on this machine Firefox and Brave connected by default and failed after alignment; real meeting services were not tested). Restore daily settings before an important call, or turn off only the WebRTC item.

## What it does

- **Check** — compare against 15 built-in regional profiles and see how the time zone, language, regional format, browser policies, and egress IP match, with a deviation score (not a website pass rate).
- **Align** — choose a Standard, Deep, custom, or saved initial-state template. Settings are backed up before changes; the default auto mode follows egress region changes, while manual mode leaves control to you.
- **Restore** — restore the daily configuration, resume an interrupted recovery, restore one browser or item, verify the result, and export a readable alignment report.

## Features

- 15 built-in regional profiles: China, Japan, Singapore, the United Kingdom, six US time zones, Eastern Australia, Eastern Canada, Germany, and France.
- **Auto target region** based on the current egress IP; it matches both country and IANA time zone and does not guess unknown regions.
- Standard, deep and custom templates, plus editable initial-state templates covering time zone, environment variables, browser policies, language list, and regional format.
- Automatic backup before changes, a durable transaction journal, “continue recovery”, and verification after restoring. Later user edits are not blindly overwritten.
- Four browsers — Chrome, Edge, Firefox, Brave — with UI language, preferred web language, and WebRTC IP handling. Per-browser switches and item restore are available. Firefox UI language needs an installed language pack; if missing, only that item is skipped with an explanation.
- A difference score, per-item detection results, and an exportable readable alignment report.
- Minimize to tray: left-click the tray icon to restore the window; right-click for Start, Restore, Check again, Open window or Quit.
- After every successful start or restore, EnvAlign runs detection again automatically (failed or rolled-back operations are skipped). The score is a weighted hint, not a website pass rate; see [SCORING.md](SCORING.md).
- **External node check**: links to ipinfo.io, Scamalytics, and BrowserLeaks with copyable AI prompts. The app does not scrape these sites or upload reports. It reminds you that IP ownership, network type and reputation usually matter more than time zone/language alignment.
- Local diagnostics and feedback exports (no automatic upload; review the contents before sharing). The feedback dialog includes GitHub Issues guidance, expandable steps and a “copy an AI prompt” button; the repository provides bug and idea issue templates.
- If EnvAlign is not running as administrator, a notice below the status bar says that alignment will not take effect and explains how to reopen it.
- Requests administrator by default: double-clicking the app or shortcut prompts for Windows UAC confirmation, then starts elevated.

## Download

Download the versioned installer from GitHub Releases and compare its SHA-256 with the checksum in the release notes.

Current version: **0.3.0** (2026-12-28). The installer is `EnvAlign-Setup-v0.3.0.exe`, 26,021,880 bytes, SHA-256 `8E303651B1C0EE5617428E972F01F713D159B2B2522637C481E26432B7D7053F`.

This build is signed with a **local self-signed certificate** (`EnvAlign Local Code Signing`). It is trusted only where that certificate is installed, **not by the public**; other computers will still show an unknown publisher until the certificate is trusted. The SignPath Foundation application for public trusted signing is pending.

## Repository layout

- `最终打包代码/` — **the authoritative runtime source of this release** (readable bundled JS, GUI, and CSS).
  - `core/` — core logic, detection, backup/restore, four-browser adapters and transactions, diagnostics.
  - `assets/gui/` — user interface.
  - `installer.iss` — Inno Setup packaging script.
  - `core/files.json` — hash manifest of the complete release payload, including the runtime and native helper.
- `上游源码/` — the upstream v0.2.0-rc.2 source (MIT), including the `src-tauri` launcher source and change history.
- `docs/` — screenshots and the v0.3.0 release notes.
- `BUILDING.md` — how to build from source.
- `PRIVACY.md` — privacy policy; `CODE_SIGNING.md` — code signing policy.

### Important: upstream TypeScript is not fully in sync

The upstream package contained TypeScript, but later fixes and UI changes were made directly to the bundled JavaScript. `上游源码/src` therefore does **not** include all behavior of this release. For review or rebuilds, use `最终打包代码/` as the source of record; see `BUILDING.md`.

## Building

See [BUILDING.md](BUILDING.md). It requires Windows, Rust 1.93.0 with the MSVC toolchain, the Node v24.18.1 runtime, and Inno Setup 6.7.4 or newer. The manifest `最终打包代码/core/files.json` covers the full payload runtime and helper binaries; the source repository tracks only the text source.

## Privacy and networking

See [PRIVACY.md](PRIVACY.md). In short: no accounts, no telemetry, no uploads to the maintainer. **Opening the app runs a detection automatically**: it does a system DNS lookup for api.anthropic.com and queries ipwho.is and ipinfo.io for the egress IP; while the app is open it also checks the egress IP about every 30 seconds. Those services can see your IP / DNS query. Clicking a site in the node check opens it in your default browser. Sending a report to an AI service is entirely your choice. Browser policy reads and writes happen only in local registry/configuration files.

## Code signing policy

**Free code signing provided by [SignPath.io](https://about.signpath.io), certificate by [SignPath Foundation](https://signpath.org).**

- Roles and team: [CODE_SIGNING.md](CODE_SIGNING.md)
- Privacy policy: [PRIVACY.md](PRIVACY.md)
- Each signing request is manually approved by the release approver; binaries are built from this repository by CI.

## License and origin

MIT License, see [LICENSE.txt](LICENSE.txt). This project is based on CC-Fix v0.2.0-rc.2 (MIT, Copyright (c) 2026 cc-fix contributors) and keeps the original copyright notice. It is not affiliated with Anthropic or any other vendor.

## Contributing

Issues and pull requests are welcome. Please include the Windows version and steps to reproduce. Do not post sensitive logs in public issues; contact the maintainer for security reports.
