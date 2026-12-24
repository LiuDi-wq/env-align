# EnvAlign (环境特征对齐器)

[中文说明](README.md) · [Changelog](CHANGELOG.md) · [Scoring notes](SCORING.md)

**Make Windows' regional environment clear, aligned, and reversible.** EnvAlign checks whether the time zone, language, regional format, browser policies, and egress IP match a target region. Apply only the items you choose, then restore your original settings later.

<p align="center">
  <img src="docs/screenshots/main-wide-light-dark.png" alt="EnvAlign main window: light and dark themes" width="1000">
</p>
<p align="center"><sub>Interface preview (mockup): light and dark themes.</sub></p>

It is **not a VPN**: it does not provide, switch, or change proxies or your egress IP; it only inspects and adjusts Windows environment features. Windows 10/11 x64 only.

> **Read first**: this tool changes Windows user settings. Read the warnings in the app before the first launch and keep a backup. Check whether using it complies with the services you access; using it to hide your location may violate their terms.

## What it does

- **Check** — compare against 15 built-in regional profiles and see how the time zone, language, regional format, browser policies, and egress IP match, with a deviation score (not a website pass rate).
- **Align** — choose a Standard, Deep, or custom template. Settings are backed up before changes; browser policies apply to Chrome and Edge only.
- **Restore** — restore your normal configuration, resume an interrupted recovery, verify the result, and export a readable alignment report.

## Interface

<p align="center">
  <img src="docs/screenshots/full-page-light-dark.png" alt="EnvAlign full interface: light and dark themes" width="780">
</p>
<p align="center"><sub>Full interface preview (mockup): light at the top, dark below. Actual text follows the current release.</sub></p>

## Features

- 15 built-in regional profiles: China, Japan, Singapore, the United Kingdom, six US time zones, Eastern Australia, Eastern Canada, Germany, and France.
- **Auto target region** based on the current egress IP; it matches both country and IANA time zone and does not guess unknown regions.
- Standard, deep, and custom templates: time zone, environment variables, browser policies, language list, and regional format.
- Automatic backup before changes, “continue recovery,” and verification after restoring.
- A difference score, per-item detection results, and an exportable readable alignment report.
- Minimize to tray: left-click the tray icon to restore the window; right-click for Start, Restore, Check again, Open window or Quit.
- After every successful start or restore, EnvAlign runs detection again automatically (failed or rolled-back operations are skipped). The deviation score is a weighted hint, not a website pass rate; see [SCORING.md](SCORING.md) (Chinese) for the weights and sources.
- **External node check**: links to ipinfo.io, Scamalytics, and BrowserLeaks, with copyable AI prompts. The app does not scrape these sites or upload reports.
- The node check first reminds you that IP ownership, network type and reputation usually matter more than time zone/language alignment; all four prompts ask the AI to explain what a “good IP” means for your purpose and what data is missing, without relying on a single score.
- Egress IP change reminder: checks about every 30 seconds, and asks whether to switch or keep the current settings. It never changes settings automatically.
- Local diagnostics and feedback exports (no automatic upload; review the contents before sharing). The feedback dialog includes GitHub Issues guidance, expandable steps and a “copy an AI prompt” button; the repository provides bug and idea issue templates.
- Browser policies are written for Chrome and Edge only. Other browsers are not covered.
- If EnvAlign is not running as administrator, a notice below the status bar says that alignment will not take effect and explains how to reopen it as administrator.
- Requests administrator by default: double-clicking the app or shortcut prompts for Windows UAC confirmation, then starts elevated. No right-click → Run as administrator needed.

## Download

Download the versioned installer from GitHub Releases and compare its SHA-256 with the checksum in the release notes.

This source snapshot corresponds to a modified 0.2.0-rc.2 (Security Revision 9 supplementary update): the installer SHA-256 is `8161C9ED01CF1846A9EA7820067B05614DF2B04112977DF45D63CDED4F968547`. That build is signed with a **local self-signed certificate**. It is not publicly trusted; use the official SignPath-signed release when available.

## Repository layout

- `最终打包代码/` — **the authoritative runtime source of this release** (readable bundled JS, GUI, and CSS).
  - `core/` — core logic, detection, backup/restore, and diagnostics.
  - `assets/gui/` — user interface.
  - `installer.iss` — Inno Setup packaging script.
- `上游源码/` — the upstream v0.2.0-rc.2 source (MIT), including `src-tauri` launcher source and change history.
- `变更/` — upstream change patches.
- `BUILDING.md` — how to build from source.
- `PRIVACY.md` — privacy policy.
- `CODE_SIGNING.md` — code signing policy.

### Important: upstream TypeScript is not fully in sync

The upstream package contained TypeScript, but many later fixes and UI changes were made directly to the bundled JavaScript. `上游源码/src` therefore does **not** include all behavior of this release. For review or rebuilds, use `最终打包代码/` as the source of record; see `BUILDING.md`.

## Building

See [BUILDING.md](BUILDING.md). It requires Windows, Rust 1.93.0 with the MSVC toolchain, the Node v24.18.1 runtime, and Inno Setup 6.7.4 or newer.

## Privacy and networking

See [PRIVACY.md](PRIVACY.md). In short: no accounts, no telemetry, no uploads to the maintainer. **Opening the app runs a detection automatically**: it does a system DNS lookup for api.anthropic.com and queries ipwho.is and ipinfo.io for the egress IP; while the app is open it also checks the egress IP about every 30 seconds. Those services can see your IP / DNS query. Clicking a site in the node check opens it in your default browser. Sending a report to an AI service is entirely your choice.

## Code signing policy

**Free code signing provided by [SignPath.io](https://about.signpath.io), certificate by [SignPath Foundation](https://signpath.org).**

- Roles and team: [CODE_SIGNING.md](CODE_SIGNING.md)
- Privacy policy: [PRIVACY.md](PRIVACY.md)
- Each signing request is manually approved by the release approver; binaries are built from this repository by CI.

## License and origin

MIT License, see [LICENSE.txt](LICENSE.txt). This project is based on CC-Fix v0.2.0-rc.2 (MIT, Copyright (c) 2026 cc-fix contributors) and keeps the original copyright notice. It is not affiliated with Anthropic or any other vendor.

## Contributing

Issues and pull requests are welcome. Please include the Windows version and steps to reproduce. Do not post sensitive logs in public issues; contact the maintainer for security reports.
