#!/usr/bin/env node
import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);
import {
  CHINESE_FONT_PATTERNS,
  baseUrlPlugin,
  browserPolicyPlugin,
  createConsistencyPlugin,
  detectRunningBrowsers,
  dnsPlugin,
  fetchIpIntelligence,
  fontsPlugin,
  isChineseFontFileName,
  isSafeFontFileName,
  languagePlugin,
  localePlugin,
  proxyPlugin,
  readHistory,
  recordCheck,
  recordFixSummary,
  recordFontAction,
  runDetection,
  timezonePlugin,
  utcOffsetPlugin,
  winRegionPlugin
} from "./chunk-ZQINTBLD.js";
import {
  CUSTOM_ITEMS,
  DEFAULT_REGION,
  RegionResolutionError,
  TARGET_REGIONS,
  autoRegionFromIp,
  createPersistRuntime,
  defaultPersistRoot,
  getTargetRegion,
  parseRegionCode,
  resolveProtectionRequest,
  resolveRegion,
  TransactionJournalRepository,
  statePaths,
  setProgressListener
} from "./chunk-FWUSOEWI.js";
import {
  attachmentsReady,
  buildPackage,
  clearAttachments,
  formatSize,
  logGuiEvent,
  logOperation,
  openFeedbackFolder,
  readDraft,
  receiveAttachment,
  revealFile,
  saveDraft,
  savePackage,
  scan,
  sendPackage
} from "./diagnostics.js";

// src/gui/server.ts
import http from "http";
import { createHash as createHash2 } from "crypto";
import { mkdir as mkdir2, readFile as readFile2, rename as rename2, writeFile as writeFile2 } from "fs/promises";
import { fileURLToPath } from "url";

// src/gui/index.html
var gui_default = '<!DOCTYPE html>\r\n<html lang="zh-CN">\r\n<head>\r\n<meta charset="UTF-8">\r\n<meta name="viewport" content="width=device-width, initial-scale=1.0">\r\n<title>环境特征对齐器</title>\r\n<link rel="stylesheet" href="/assets/gui/app.css">\r\n</head>\r\n<body>\r\n<div class="container">\r\n  <header>\r\n    <h1><svg class="icon" aria-hidden="true" viewBox="0 0 24 24"><path d="M12 2 4 5v6c0 5 3.4 9.7 8 11 4.6-1.3 8-6 8-11V5l-8-3Zm0 3.1 5 1.9v4c0 3.5-2.2 6.9-5 8-2.8-1.1-5-4.5-5-8V7l5-1.9Z"/></svg> 环境特征对齐器</h1>\r\n    <button class="btn btn-refresh btn-small" id="btnGuide">使用引导</button>\r\n    <button class="btn btn-problem btn-small" id="btnProblem">遇到问题？有想法？</button>\r\n    <button class="btn btn-off btn-small" id="btnFeedbackFolder">打开反馈文件夹</button> <button class="btn btn-off btn-small" id="btnTheme">暗色</button> <label class="switch-row" id="helpRow"><input type="checkbox" role="switch" id="helpSwitch" checked><span class="switch" aria-hidden="true"></span><span id="helpText">问号说明：开</span></label> <button type="button" class="help" data-help="header" aria-label="说明" aria-expanded="false">?</button>\r\n  </header>\r\n  <div class="status-bar" role="status" aria-live="polite" aria-label="环境状态">\r\n    <div class="status-dot" id="statusDot"></div>\r\n    <span id="statusText">检测中...</span>\r\n    <label class="switch-row" id="remindRow"><input type="checkbox" role="switch" id="remindSwitch"><span class="switch" aria-hidden="true"></span><span id="remindText">提醒还原：开</span></label>\r\n    <label class="switch-row" id="backgroundRow" hidden><input type="checkbox" role="switch" id="backgroundSwitch"><span class="switch" aria-hidden="true"></span><span id="backgroundText">点 × 直接关闭</span></label><button type="button" class="help" data-help="switches" aria-label="说明" aria-expanded="false">?</button>\r\n  </div>\r\n\r\n  <!-- 对齐流卡片 -->\r\n  <div class="fix-card" id="fixCard">\r\n    <h3 id="fixTitle">对齐进行中…</h3>\r\n    <div id="progressBox" hidden>\r\n      <div class="tube" id="progressTube" role="progressbar" aria-label="进度" aria-valuemin="0" aria-valuemax="100"><div class="tube-fill" id="progressFill"></div></div>\r\n      <p id="progressText"></p>\r\n      <p id="progressStuck" class="progress-stuck" role="alert" hidden></p>\r\n      <p id="scanResult" class="scan-result" role="status" hidden></p>\r\n    </div>\r\n    <div id="stepList"></div>\r\n    <div class="sum-bar" id="sumBar"></div>\r\n    <div class="browser-hint" id="browserHint"></div>\r\n<div class="signals fonts-panel" id="fontsPanel">\r\n  <p id="fontsStatus"></p>\r\n  <div class="inline-actions">\r\n    <button class="btn" id="btnFontsRestore"><svg class="icon" aria-hidden="true" viewBox="0 0 24 24"><path d="M4 5h16v3H4V5Zm2 5h12v3H6v-3Zm3 5h6v3H9v-3Z"/></svg> 还原中文字体</button><button type="button" class="help" data-help="fonts" aria-label="说明" aria-expanded="false">?</button>\r\n  </div>\r\n</div>\r\n  </div>\r\n\r\n  <!-- 检测流卡片 -->\r\n  <div class="detect-card" id="detectCard">\r\n    <h3 id="detectTitle">检测进行中…</h3>\r\n    <div id="detectList"></div>\r\n  </div>\r\n\r\n  <div id="content"><div class="loading"><div class="spinner"></div><p>正在打开...</p></div></div>\r\n\r\n  <!-- 最近操作面板 -->\r\n  <details class="history-panel" id="historyPanel">\r\n    <summary><svg class="icon" aria-hidden="true" viewBox="0 0 24 24"><path d="M12 5a7 7 0 1 1-6.7 5H3l3-3 3 3H7.3A5 5 0 1 0 12 7V5Zm-1 3h2v4l3 2-1 1-4-2.7V8Z"/></svg> 最近操作</summary>\r\n    <div id="historyList"></div>\r\n  </details>\r\n</div>\r\n<div class="toast" id="toast" role="status" aria-live="polite" aria-label="通知"></div>\r\n<script type="module" src="/assets/gui/app.js"></script>\r\n</body>\r\n</html>\r\n';

// src/gui/session.ts
import { randomBytes, timingSafeEqual } from "crypto";
function token(bytes = 32) {
  return randomBytes(bytes).toString("base64url");
}
function equalSecret(left, right) {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}
function cookies(header) {
  return Object.fromEntries((header ?? "").split(";").map((item) => item.trim()).filter(Boolean).map((item) => {
    const separator = item.indexOf("=");
    return separator < 0 ? [item, ""] : [item.slice(0, separator), item.slice(separator + 1)];
  }));
}
var GuiSession = class {
  bootstrapToken;
  sessionId;
  bootstrapConsumed = false;
  constructor(bootstrapToken = token(), sessionId = token()) {
    if (bootstrapToken.length < 32 || sessionId.length < 32) throw new Error("GUI session secrets are too short");
    this.bootstrapToken = bootstrapToken;
    this.sessionId = sessionId;
  }
  bootstrap(req, res, candidate, expectedOrigin) {
    if (!this.transportAllowed(req, expectedOrigin) || this.bootstrapConsumed || candidate === null || !equalSecret(candidate, this.bootstrapToken)) return false;
    this.bootstrapConsumed = true;
    res.writeHead(302, {
      Location: "/",
      "Set-Cookie": `envalign_session=${this.sessionId}; HttpOnly; SameSite=Strict; Path=/`,
      "Cache-Control": "no-store"
    });
    res.end();
    return true;
  }
  authorize(req, expectedOrigin, requireOrigin) {
    if (!this.transportAllowed(req, expectedOrigin)) return false;
    const origin = req.headers.origin;
    if (origin !== void 0 && origin !== expectedOrigin) return false;
    if (requireOrigin && origin === void 0 && (req.method ?? "GET").toUpperCase() !== "GET") return false;
    return equalSecret(cookies(req.headers.cookie).envalign_session ?? "", this.sessionId);
  }
  transportAllowed(req, expectedOrigin) {
    const remote = req.socket.remoteAddress;
    if (!(remote === "127.0.0.1" || remote === "::1" || remote === "::ffff:127.0.0.1")) return false;
    if (req.headers.host !== expectedOrigin.slice("http://".length)) return false;
    return true;
  }
};

// src/fonts/service.ts
import { spawn } from "child_process";
import { copyFile, mkdir, readdir, readFile, rm, writeFile } from "fs/promises";
import { basename, isAbsolute, join, resolve } from "path";
import { createHash, randomBytes as randomBytes2, randomUUID } from "crypto";

// src/fonts/elevated-script.ts
var FONT_REGISTRY_JSON_NAME = "fonts-hklm.json";
function psSingle(value) {
  return `'${value.replace(/'/g, "''")}'`;
}
function encodePowerShellCommand(script) {
  return Buffer.from(script, "utf16le").toString("base64");
}
function composeElevatedFontScript(options) {
  const patterns = CHINESE_FONT_PATTERNS.join("|");
  return [
    "$ErrorActionPreference = 'Continue'",
    `$nonce = ${psSingle(options.nonce)}`,
    `$markerPath = ${psSingle(options.markerPath)}`,
    `$anchor = ${psSingle(options.anchorRoot.endsWith("\\") ? options.anchorRoot : options.anchorRoot + "\\")}`,
    "$fontsDir = Join-Path $env:SystemRoot 'Fonts'",
    "$fontKey = 'HKLM:\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Fonts'",
    `$req = ${psSingle(JSON.stringify(options.request))} | ConvertFrom-Json`,
    "$cmp = [StringComparison]::OrdinalIgnoreCase",
    "function Send-WM_FONTCHANGE {",
    "  $broadcast = [IntPtr]0xffff",
    "  $WM_FONTCHANGE = 0x001D",
    "  $result = [UIntPtr]::Zero",
    "  $null = [CCFontNative]::SendMessageTimeout($broadcast, $WM_FONTCHANGE, [UIntPtr]::Zero, [IntPtr]::Zero, 2, 5000, [ref]$result)",
    "}",
    "function Assert-Anchored([string]$p, [string]$what) {",
    "  $full = [IO.Path]::GetFullPath($p)",
    "  if (-not $full.StartsWith($anchor, $cmp)) { throw ($what + ' escapes the backup anchor: ' + $p) }",
    "  return $full",
    "}",
    "function Write-Marker([hashtable]$m) { $m.nonce = $nonce; $m | ConvertTo-Json | Set-Content -LiteralPath $markerPath -Encoding utf8 }",
    "try {",
    "  Add-Type -ErrorAction Stop -TypeDefinition @'",
    "using System;",
    "using System.Runtime.InteropServices;",
    "public static class CCFontNative {",
    '  [DllImport("gdi32.dll", CharSet = CharSet.Unicode)] public static extern int AddFontResource(string path);',
    '  [DllImport("gdi32.dll", CharSet = CharSet.Unicode)] public static extern bool RemoveFontResource(string path);',
    '  [DllImport("user32.dll", SetLastError = true)] public static extern IntPtr SendMessageTimeout(IntPtr window, uint message, UIntPtr wParam, IntPtr lParam, uint flags, uint timeout, out UIntPtr result);',
    "}",
    "'@",
    "  if ($req.mode -eq 'remove') {",
    "    $expectedNames = @($req.expectedNames | ForEach-Object { [string]$_ })",
    "    if ($expectedNames.Count -eq 0) { throw 'remove inventory is empty' }",
    "    foreach ($name in $expectedNames) {",
    "      if ($name -notmatch '^[\\w.-]+\\.(ttf|ttc)$') { throw ('invalid expected font name: ' + $name) }",
    "    }",
    "    $names = @(Get-ChildItem -LiteralPath $fontsDir | Where-Object { $_.Name -match '" + patterns + "' } | ForEach-Object { $_.Name })",
    "    foreach ($name in $names) {",
    "      if ($name -notmatch '^[\\w.-]+\\.(ttf|ttc)$') { throw ('invalid font name: ' + $name) }",
    "    }",
    "    $expectedNormalized = @($expectedNames | ForEach-Object { $_.ToLowerInvariant() } | Sort-Object -Unique)",
    "    $actualNormalized = @($names | ForEach-Object { $_.ToLowerInvariant() } | Sort-Object -Unique)",
    "    if ($expectedNormalized.Count -ne $expectedNames.Count -or @(Compare-Object $expectedNormalized $actualNormalized).Count -ne 0) { throw 'font inventory changed after backup' }",
    "    $pendingReboot = @()",
    "    $scheduledDeleteNames = @()",
    "    foreach ($name in $names) {",
    "      $full = Join-Path $fontsDir $name",
    "      if (Test-Path -LiteralPath $full) {",
    "        $null = [CCFontNative]::RemoveFontResource($full)",
    "        try { Remove-Item -LiteralPath $full -Force -ErrorAction Stop }",
    "        catch { $pendingReboot += $name }",
    "      }",
    "    }",
    "    foreach ($v in (Get-Item $fontKey).Property) {",
    "      $data = (Get-ItemProperty $fontKey -Name $v).$v",
    "      if ($data -and ($names -contains [IO.Path]::GetFileName([string]$data))) {",
    "        try { Remove-ItemProperty $fontKey -Name $v -ErrorAction Stop } catch {}",
    "      }",
    "    }",
    "    if ($pendingReboot.Count -gt 0) {",
    "      $key = 'HKLM:\\SYSTEM\\CurrentControlSet\\Control\\Session Manager'",
    "      $existing = @((Get-ItemProperty $key -Name PendingFileRenameOperations -ErrorAction SilentlyContinue).PendingFileRenameOperations)",
    "      $existingDeleteSources = @{}",
    "      for ($i = 0; $i -lt $existing.Count; $i += 2) {",
    "        $source = [string]$existing[$i]",
    "        $destination = if ($i + 1 -lt $existing.Count) { [string]$existing[$i + 1] } else { '' }",
    "        if ($destination -eq '') { $existingDeleteSources[$source.ToLowerInvariant()] = $true }",
    "      }",
    "      $entries = @()",
    "      foreach ($name in $pendingReboot) {",
    "        $source = '\\??\\' + (Join-Path $fontsDir $name)",
    "        if (-not $existingDeleteSources.ContainsKey($source.ToLowerInvariant())) {",
    "          $entries += $source; $entries += ''; $scheduledDeleteNames += $name",
    "          $existingDeleteSources[$source.ToLowerInvariant()] = $true",
    "        }",
    "      }",
    "      if ($entries.Count -gt 0) { Set-ItemProperty $key -Name PendingFileRenameOperations -Value ($existing + $entries) -Type MultiString -ErrorAction Stop }",
    "    }",
    "    Send-WM_FONTCHANGE",
    "    Write-Marker @{ ok = $true; pendingReboot = $pendingReboot; scheduledDeleteNames = $scheduledDeleteNames }",
    "  } elseif ($req.mode -eq 'restore') {",
    "    $backupDir = Assert-Anchored ([string]$req.backupDir) 'backup dir'",
    "    $files = @(Get-ChildItem -LiteralPath $backupDir -Force)",
    "    foreach ($f in $files) {",
    "      if ($f.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw ('reparse point in backup: ' + $f.Name) }",
    "      if ($f.Name -notmatch '^[\\w.-]+\\.(ttf|ttc)$') { throw ('unexpected file in backup: ' + $f.Name) }",
    "    }",
    "    $writes = @()",
    "    if ($req.regJsonPath) {",
    "      $regJson = Assert-Anchored ([string]$req.regJsonPath) 'registry json'",
    "      if ([IO.Path]::GetFileName($regJson) -ne 'fonts-hklm.json') { throw 'unexpected registry json name' }",
    "      $ri = Get-Item -LiteralPath $regJson -Force",
    "      if ($ri.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'registry json is a reparse point' }",
    "      $entries = (Get-Content -LiteralPath $regJson -Raw | ConvertFrom-Json).entries",
    "      if ($entries) {",
    "        foreach ($p in $entries.PSObject.Properties) {",
    "          $name = [string]$p.Name",
    "          $data = [string]$p.Value",
    `          if ($name -notmatch '^[^\\\\/:*?"<>|\\x00-\\x1F]{1,200}$') { throw ('unsafe registry value name: ' + $name) }`,
    "          $leaf = if ($data.StartsWith($fontsDir + '\\', $cmp)) { $data.Substring($fontsDir.Length + 1) } else { $data }",
    `          if ($leaf -match '^[^\\\\/:*?"<>|\\x00-\\x1F]{1,260}$') { $writes += ,@($name, $data) }`,
    "          elseif ([string](Get-Item $fontKey).GetValue($name) -cne $data) { throw ('unsafe registry value data: ' + $data) }",
    "        }",
    "      }",
    "    }",
    "    foreach ($f in $files) {",
    "      $destination = Join-Path $fontsDir $f.Name",
    "      Copy-Item -LiteralPath $f.FullName -Destination $destination -Force",
    "      $null = [CCFontNative]::AddFontResource($destination)",
    "    }",
    "    foreach ($w in $writes) { New-ItemProperty -Path $fontKey -Name $w[0] -Value $w[1] -PropertyType String -Force | Out-Null }",
    "    $scheduledDeleteNames = @($req.scheduledDeleteNames | ForEach-Object { [string]$_ })",
    "    if ($scheduledDeleteNames.Count -gt 0) {",
    "      $ownedDeleteSources = @{}",
    "      foreach ($name in $scheduledDeleteNames) {",
    "        if ($name -notmatch '^[\\w.-]+\\.(ttf|ttc)$') { throw ('invalid scheduled font name: ' + $name) }",
    "        $sourceKey = ('\\??\\' + (Join-Path $fontsDir $name)).ToLowerInvariant()",
    "        if ($ownedDeleteSources.ContainsKey($sourceKey)) { $ownedDeleteSources[$sourceKey]++ } else { $ownedDeleteSources[$sourceKey] = 1 }",
    "      }",
    "      $key = 'HKLM:\\SYSTEM\\CurrentControlSet\\Control\\Session Manager'",
    "      $existing = @((Get-ItemProperty $key -Name PendingFileRenameOperations -ErrorAction SilentlyContinue).PendingFileRenameOperations)",
    "      $kept = @()",
    "      for ($i = 0; $i -lt $existing.Count; $i += 2) {",
    "        $source = [string]$existing[$i]",
    "        $destination = if ($i + 1 -lt $existing.Count) { [string]$existing[$i + 1] } else { '' }",
    "        $sourceKey = $source.ToLowerInvariant()",
    "        $ownedDelete = ($destination -eq '') -and $ownedDeleteSources.ContainsKey($sourceKey) -and ($ownedDeleteSources[$sourceKey] -gt 0)",
    "        if ($ownedDelete) { $ownedDeleteSources[$sourceKey]-- } else { $kept += $source; $kept += $destination }",
    "      }",
    "      if ($kept.Count -gt 0) { Set-ItemProperty $key -Name PendingFileRenameOperations -Value $kept -Type MultiString -ErrorAction Stop }",
    "      elseif ($existing.Count -gt 0) { Remove-ItemProperty $key -Name PendingFileRenameOperations -ErrorAction Stop }",
    "    }",
    "    Send-WM_FONTCHANGE",
    "    Write-Marker @{ ok = $true; pendingReboot = @(); scheduledDeleteNames = @() }",
    "  } else { throw 'unknown mode' }",
    "} catch {",
    "  Write-Marker @{ ok = $false; error = ([string]$_.Exception.Message) }",
    "}"
  ].join("\n");
}
function buildElevationLauncherArgs(script) {
  const inner = encodePowerShellCommand(script);
  const launcher = `Start-Process -FilePath 'powershell.exe' -Verb RunAs -Wait -ArgumentList @('-NoProfile','-NonInteractive','-EncodedCommand','${inner}')`;
  return ["-NoProfile", "-NonInteractive", "-Command", launcher];
}

// src/fonts/service.ts
function sha256(data) {
  return createHash("sha256").update(data).digest("hex");
}
async function readFontRegistrationsFromRegistry() {
  const command = [
    "$key = 'HKLM:\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Fonts'",
    "$o = [ordered]@{}",
    "foreach ($p in (Get-Item $key).Property) { $o[$p] = [string](Get-ItemProperty $key -Name $p).$p }",
    "$o | ConvertTo-Json -Compress"
  ].join("; ");
  const text = await new Promise((resolveRead, rejectRead) => {
    const child = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", command], { windowsHide: true });
    let stdout = "";
    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString("utf8");
    });
    child.on("error", rejectRead);
    child.on("close", (code) => code === 0 ? resolveRead(stdout) : rejectRead(new Error("registry read failed: " + code)));
  });
  const parsed = JSON.parse(text);
  return typeof parsed === "object" && parsed !== null ? parsed : {};
}
function parseRegFileToEntries(text) {
  const entries = {};
  let inFontsKey = false;
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line.length === 0) continue;
    if (line.startsWith("[")) {
      inFontsKey = /^\[HKEY_LOCAL_MACHINE\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Fonts\]$/i.test(line);
      continue;
    }
    if (!inFontsKey) continue;
    const match = /^"((?:[^"\\]|\\.)*)"\s*=\s*"((?:[^"\\]|\\.)*)"\s*(?:;.*)?$/.exec(line);
    if (match === null) continue;
    const unescape = (value) => value.replace(/\\(.)/g, (_, ch) => ch === "\\" || ch === '"' ? ch : `\\${ch}`);
    entries[unescape(match[1])] = unescape(match[2]);
  }
  return entries;
}
function validatePrivilegedRequest(request, anchorRoot) {
  if (request.mode !== "remove" && request.mode !== "restore") return `unknown mode: ${request.mode}`;
  if (request.mode === "remove") {
    if (!Array.isArray(request.expectedNames) || request.expectedNames.length === 0) return "remove inventory is empty";
    const normalized = /* @__PURE__ */ new Set();
    for (const name of request.expectedNames) {
      if (!isSafeFontFileName(name)) return `invalid font name: ${name}`;
      normalized.add(name.toLowerCase());
    }
    if (normalized.size !== request.expectedNames.length) return "remove inventory contains duplicates";
    return null;
  }
  const anchor = resolve(anchorRoot).toLowerCase();
  const anchored = (value) => {
    if (!isAbsolute(value)) return false;
    const full = resolve(value).toLowerCase();
    return full === anchor || full.startsWith(anchor.endsWith("\\") ? anchor : anchor + "\\");
  };
  if (request.backupDir === void 0 || !anchored(request.backupDir)) return "backup dir escapes the backup anchor";
  if (request.regJsonPath !== void 0) {
    if (!anchored(request.regJsonPath)) return "registry json escapes the backup anchor";
    if (basename(request.regJsonPath) !== FONT_REGISTRY_JSON_NAME) return "unexpected registry json name";
  }
  for (const name of request.scheduledDeleteNames ?? []) {
    if (!isSafeFontFileName(name)) return `invalid scheduled font name: ${name}`;
  }
  return null;
}
function createFontFixService(options) {
  const stateRoot = options.stateRoot;
  const fontsDir = options.fontsDir ?? join(process.env.SystemRoot ?? "C:\\Windows", "Fonts");
  const backupRoot = join(stateRoot, "font-backup");
  const lastMarker = join(stateRoot, "font-remove-last.json");
  const now = options.now ?? (() => /* @__PURE__ */ new Date());
  const readFontRegistrations = options.readFontRegistrations ?? readFontRegistrationsFromRegistry;
  const runner = options.runner ?? createElevatedFontRunner(stateRoot);
  async function foundFonts() {
    try {
      const files = await readdir(fontsDir);
      const found = /* @__PURE__ */ new Set();
      for (const file of files) {
        if (isChineseFontFileName(file)) found.add(file);
      }
      return [...found].sort();
    } catch {
      return [];
    }
  }
  async function isCompleteProductBackup(dir) {
    try {
      const fontsSub = join(dir, "fonts");
      const entries = await readdir(fontsSub, { withFileTypes: true });
      if (entries.length === 0 || entries.some((entry) => !entry.isFile())) return false;
      const parsed = JSON.parse(await readFile(join(dir, "manifest.json"), "utf8"));
      if (!Array.isArray(parsed) || parsed.length !== entries.length) return false;
      const manifestNames = parsed.map((entry) => String(entry.name)).sort();
      const fileNames = entries.map((entry) => entry.name).sort();
      if (manifestNames.some((name) => !isSafeFontFileName(name)) || manifestNames.some((name, index) => name !== fileNames[index])) return false;
      try {
        await readFile(join(dir, FONT_REGISTRY_JSON_NAME), "utf8");
      } catch {
        await readFile(join(dir, "fonts-hklm.reg"));
      }
      await readFile(join(dir, "restore-fonts.ps1"), "utf8");
      return true;
    } catch {
      return false;
    }
  }
  async function latestBackupDir() {
    try {
      const entries = await readdir(backupRoot, { withFileTypes: true });
      const dirs = entries.filter((e) => e.isDirectory()).map((e) => e.name);
      dirs.sort().reverse();
      for (const name of dirs) {
        const dir = join(backupRoot, name);
        if (await isCompleteProductBackup(dir)) return dir;
      }
      return null;
    } catch {
      return null;
    }
  }
  async function lastRemovalState() {
    try {
      const parsed = JSON.parse(await readFile(lastMarker, "utf8"));
      const pending = Array.isArray(parsed.pendingReboot) ? parsed.pendingReboot.filter((name) => typeof name === "string" && isSafeFontFileName(name)) : [];
      const scheduled = Array.isArray(parsed.scheduledDeleteNames) ? parsed.scheduledDeleteNames.filter((name) => typeof name === "string" && isSafeFontFileName(name)) : pending;
      return { pendingReboot: pending, scheduledDeleteNames: scheduled };
    } catch {
      return { pendingReboot: [], scheduledDeleteNames: [] };
    }
  }
  async function status() {
    const found = await foundFonts();
    const backupDir = await latestBackupDir();
    return Object.freeze({ fontsDir, found, backedUp: backupDir !== null, backupDir, pendingReboot: (await lastRemovalState()).pendingReboot });
  }
  async function ensureRegistryJson(dir) {
    const jsonPath = join(dir, FONT_REGISTRY_JSON_NAME);
    try {
      await readFile(jsonPath, "utf8");
      return jsonPath;
    } catch {
    }
    try {
      const all = parseRegFileToEntries(await readFile(join(dir, "fonts-hklm.reg"), "utf16le"));
      const entries = Object.fromEntries(
        Object.entries(all).filter(([, data]) => isChineseFontFileName(String(data).split("\\").pop() ?? ""))
      );
      await writeFile(jsonPath, JSON.stringify({ version: 1, entries }, null, 2), "utf8");
    } catch {
    }
    return jsonPath;
  }
  async function verifyRestoredBackup(dir, regJsonPath) {
    let manifest;
    try {
      const parsed = JSON.parse(await readFile(join(dir, "manifest.json"), "utf8"));
      if (!Array.isArray(parsed) || parsed.length === 0) return "备份清单为空";
      manifest = parsed;
    } catch {
      return "无法读取备份清单";
    }
    for (const entry of manifest) {
      if (!isSafeFontFileName(entry.name) || !Number.isSafeInteger(entry.bytes) || entry.bytes < 0 || !/^[a-f0-9]{64}$/iu.test(entry.sha256)) {
        return `备份清单无效：${String(entry.name)}`;
      }
      try {
        const live = await readFile(join(fontsDir, entry.name));
        if (live.length !== entry.bytes || sha256(live) !== entry.sha256.toLowerCase()) return `${entry.name} 内容不匹配`;
      } catch {
        return `${entry.name} 不存在`;
      }
    }
    try {
      const document = JSON.parse(await readFile(regJsonPath, "utf8"));
      const expected = document.entries ?? {};
      const actual = await readFontRegistrations();
      for (const [name, data] of Object.entries(expected)) {
        if (actual[name] !== data) return `注册表项不匹配：${name}`;
      }
    } catch {
      return "无法验证字体注册表";
    }
    return null;
  }
  async function validateBackupMaterial(dir, regJsonPath) {
    let manifest;
    try {
      const parsed = JSON.parse(await readFile(join(dir, "manifest.json"), "utf8"));
      if (!Array.isArray(parsed) || parsed.length === 0) return "备份清单为空";
      manifest = parsed;
    } catch {
      return "无法读取备份清单";
    }
    const names = /* @__PURE__ */ new Set();
    for (const entry of manifest) {
      const normalized = String(entry.name).toLowerCase();
      if (!isSafeFontFileName(entry.name) || names.has(normalized) || !Number.isSafeInteger(entry.bytes) || entry.bytes < 0 || !/^[a-f0-9]{64}$/iu.test(entry.sha256)) {
        return `备份清单无效：${String(entry.name)}`;
      }
      names.add(normalized);
      try {
        const data = await readFile(join(dir, "fonts", entry.name));
        if (data.length !== entry.bytes || sha256(data) !== entry.sha256.toLowerCase()) return `${entry.name} 内容不匹配`;
      } catch {
        return `${entry.name} 不存在`;
      }
    }
    try {
      const files = await readdir(join(dir, "fonts"), { withFileTypes: true });
      if (files.length !== manifest.length || files.some((entry) => !entry.isFile() || !names.has(entry.name.toLowerCase()))) return "字体文件集合与清单不一致";
      const document = JSON.parse(await readFile(regJsonPath, "utf8"));
      if (document.version !== 1 || typeof document.entries !== "object" || document.entries === null || Array.isArray(document.entries)) return "字体注册表备份无效";
      for (const [name, data] of Object.entries(document.entries)) {
        if (typeof name !== "string" || typeof data !== "string") return "字体注册表备份无效";
      }
    } catch {
      return "无法读取字体注册表备份";
    }
    return null;
  }
  async function allocateBackupDir(stamp) {
    await mkdir(backupRoot, { recursive: true });
    for (let suffix = 0; suffix < 1e4; suffix += 1) {
      const name = suffix === 0 ? stamp : `${stamp}-${String(suffix).padStart(4, "0")}`;
      const dir = join(backupRoot, name);
      try {
        await mkdir(dir);
        return dir;
      } catch (error) {
        if (error.code !== "EEXIST") throw error;
      }
    }
    throw new Error("无法分配唯一字体备份目录");
  }
  async function createBackup(reuseExisting) {
    if (reuseExisting) {
      const existing = await latestBackupDir();
      if (existing !== null) return existing;
    }
    const stamp = now().toISOString().replace(/[:.]/g, "-");
    const dir = await allocateBackupDir(stamp);
    try {
      const fontsSub = join(dir, "fonts");
      await mkdir(fontsSub);
      const found = await foundFonts();
      if (found.length === 0) throw new Error("未发现可备份的中文字体");
      const manifest = [];
      const failed = [];
      for (const name of found) {
        if (!isSafeFontFileName(name)) {
          failed.push(name);
          continue;
        }
        const source = join(fontsDir, name);
        try {
          const data = await readFile(source);
          await copyFile(source, join(fontsSub, name));
          manifest.push({ name, bytes: data.length, sha256: sha256(data) });
        } catch {
          failed.push(name);
        }
      }
      if (failed.length > 0) throw new Error(`字体备份不完整：无法备份 ${failed.join(", ")}`);
      await writeFile(join(dir, "manifest.json"), JSON.stringify(manifest, null, 2), "utf8");
      let entries;
      try {
        const all = await readFontRegistrations();
        entries = Object.fromEntries(
          Object.entries(all).filter(([, data]) => isChineseFontFileName(String(data).split("\\").pop() ?? ""))
        );
      } catch {
        throw new Error("字体备份不完整：无法读取字体注册表");
      }
      await writeFile(join(dir, FONT_REGISTRY_JSON_NAME), JSON.stringify({ version: 1, entries }, null, 2), "utf8");
      await writeFile(join(dir, "restore-fonts.ps1"), RESTORE_HINT_SCRIPT, "utf8");
      return dir;
    } catch (error) {
      await rm(dir, { recursive: true, force: true });
      throw error;
    }
  }
  async function backup() {
    return createBackup(true);
  }
  async function remove() {
    if ((await lastRemovalState()).pendingReboot.length > 0) {
      return { ok: false, error: "仍有字体等待重启删除；请先还原或重启后再检查" };
    }
    let dir;
    try {
      dir = await createBackup(false);
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) };
    }
    const regJsonPath = join(dir, FONT_REGISTRY_JSON_NAME);
    const backupError = await validateBackupMaterial(dir, regJsonPath);
    if (backupError !== null) {
      await rm(dir, { recursive: true, force: true });
      return { ok: false, error: `字体备份无效：${backupError}` };
    }
    const manifest = JSON.parse(await readFile(join(dir, "manifest.json"), "utf8"));
    const expectedNames = manifest.map((entry) => entry.name).sort();
    const result = await runner({ mode: "remove", expectedNames });
    if (result.ok) {
      await writeFile(lastMarker, JSON.stringify({
        pendingReboot: result.pendingReboot,
        scheduledDeleteNames: result.scheduledDeleteNames,
        at: now().toISOString()
      }), "utf8");
    }
    return result;
  }
  async function restore() {
    const dir = await latestBackupDir();
    if (dir === null) return { ok: false, error: "字体备份不存在（或备份不完整）" };
    const regJsonPath = await ensureRegistryJson(dir);
    const backupError = await validateBackupMaterial(dir, regJsonPath);
    if (backupError !== null) return { ok: false, error: `字体备份无效：${backupError}` };
    const scheduledDeleteNames = (await lastRemovalState()).scheduledDeleteNames;
    const result = await runner({ mode: "restore", backupDir: join(dir, "fonts"), regJsonPath, scheduledDeleteNames });
    if (result.ok) {
      const verificationError = await verifyRestoredBackup(dir, regJsonPath);
      if (verificationError !== null) return { ok: false, error: `字体还原验证失败：${verificationError}` };
      await writeFile(lastMarker, JSON.stringify({ pendingReboot: [] }), "utf8");
    }
    return result;
  }
  return Object.freeze({ status, backup, remove, restore });
}
var RESTORE_HINT_SCRIPT = [
  "# 请使用 环境特征对齐器 GUI 的「还原中文字体」按钮；本文件仅为备份目录说明。"
].join("\n");
function parsePrivilegedMarker(text, expectedNonce) {
  try {
    const parsed = JSON.parse(text.replace(/^﻿/, ""));
    if (expectedNonce !== void 0 && parsed.nonce !== expectedNonce) return void 0;
    if (parsed.ok === true) {
      const pending = Array.isArray(parsed.pendingReboot) ? parsed.pendingReboot.filter((name) => typeof name === "string" && isSafeFontFileName(name)) : [];
      const scheduled = Array.isArray(parsed.scheduledDeleteNames) ? parsed.scheduledDeleteNames.filter((name) => typeof name === "string" && isSafeFontFileName(name)) : pending;
      return { ok: true, pendingReboot: pending, scheduledDeleteNames: scheduled };
    }
    if (parsed.ok === false) {
      const error = typeof parsed.error === "string" ? parsed.error : "特权助手失败";
      return { ok: false, error: error.length > 500 ? `${error.slice(0, 500)}…` : error };
    }
    return void 0;
  } catch {
    return void 0;
  }
}
function createElevatedFontRunner(stateRoot) {
  return async (request) => {
    const anchorRoot = resolve(join(stateRoot, "font-backup"));
    const invalid = validatePrivilegedRequest(request, anchorRoot);
    if (invalid !== null) return { ok: false, error: invalid };
    const markerPath = join(stateRoot, `font-helper-result-${randomUUID()}.json`);
    const nonce = randomBytes2(32).toString("hex");
    const script = composeElevatedFontScript({ request, anchorRoot, markerPath, nonce });
    const launcherArgs = buildElevationLauncherArgs(script);
    await mkdir(stateRoot, { recursive: true });
    try {
      await rm(markerPath, { force: true });
    } catch {
    }
    await new Promise((resolveSpawn, rejectSpawn) => {
      const child = spawn("powershell.exe", launcherArgs, { windowsHide: true });
      child.on("error", rejectSpawn);
      child.on("close", (code) => code === 0 ? resolveSpawn() : rejectSpawn(new Error("elevation spawn failed: " + code)));
    });
    const deadline = Date.now() + 6e4;
    for (; ; ) {
      try {
        const parsed = parsePrivilegedMarker(await readFile(markerPath, "utf8"), nonce);
        if (parsed !== void 0) {
          await rm(markerPath, { force: true }).catch(() => void 0);
          return parsed;
        }
      } catch {
      }
      if (Date.now() > deadline) return { ok: false, error: "特权助手超时（UAC 未确认？）" };
      await new Promise((r) => setTimeout(r, 500));
    }
  };
}

// src/detection/catalog.ts
function signalCatalog() {
  const consistency = createConsistencyPlugin(null);
  return [
    timezonePlugin,
    languagePlugin,
    localePlugin,
    { id: consistency.id, label: consistency.label },
    fontsPlugin,
    dnsPlugin,
    baseUrlPlugin,
    proxyPlugin,
    winRegionPlugin,
    utcOffsetPlugin,
    browserPolicyPlugin,
    { id: "ip-datacenter", label: "数据中心 IP" },
    { id: "ip-multi-source", label: "多源不一致" }
  ].map((p) => ({ id: p.id, label: p.label }));
}

// src/gui/server.ts
function sendJson(res, data, status = 200) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  res.end(JSON.stringify(data));
}
async function serveHtml(res) {
  // 首屏只需要主题。损坏文件的处理留给串行模板接口，以便告知用户。
  const dark = await readFile2(join(templatesFolder(), "list.json"), "utf8")
    .then(text => JSON.parse(text)?.dark === true).catch(() => false);
  res.writeHead(200, {
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "no-store",
    "Content-Security-Policy": "default-src 'self'; script-src 'self'; style-src 'self'; font-src 'self'; connect-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'"
  });
  res.end(dark ? gui_default.replace("<html ", '<html data-theme="dark" ') : gui_default);
}
function createGuiOrchestrator(createRuntime, ipIntelFetcher, browserPolicies) {
  const clients = /* @__PURE__ */ new Set();
  const MAX_SSE_CLIENTS = 16;
  let busy = false;
  let lockSerial = 0;
  let lastDetectScore = null;
  let pendingRecheck = null;
  let progress = null;
  setProgressListener((event) => {
    if (busy !== "fix") return;
    progress = event.steps ? { type: "progress", kind: event.kind, steps: event.steps.map((step) => ({ ...step, name: FAILED_STEP_LABELS[step.id] ?? step.id })) } : { ...progress, type: "progress", wait: event.wait };
    broadcast(progress);
  });
  const broadcast = (event) => {
    void logGuiEvent(event);
    const data = `data: ${JSON.stringify(event)}

`;
    for (const res of clients) {
      if (res.writableEnded || res.destroyed) {
        clients.delete(res);
        continue;
      }
      res.write(data);
    }
  };
  let runtimePromise;
  let fontFixPromise;
  const getFontFix = () => {
    fontFixPromise ??= createFontFixService({ stateRoot: defaultPersistRoot(process.env) });
    return fontFixPromise;
  };
  const getRuntime = () => {
    runtimePromise ??= createRuntime().catch((error) => {
      runtimePromise = void 0;
      throw error;
    });
    return runtimePromise;
  };
  return Object.freeze({
    getFontFix,
    broadcast,
    /** 网页中途重新打开时，补发现在做到哪了。 */
    currentProgress: () => busy === "fix" ? progress : null,
    attachSse: (req, res) => {
      if (clients.size >= MAX_SSE_CLIENTS) return false;
      clients.add(res);
      res.on("error", () => clients.delete(res));
      req.on("close", () => clients.delete(res));
      return true;
    },
    /** kind：fix 是启动、还原、恢复；check 是检测；fonts 是还原字体。 */
    tryAcquireLock: (res, kind) => {
      if (busy) {
        // 自动检测只读、可丢；用户点的启动/还原应先做，别让网络慢拖住按钮。
        if (kind === "fix" && busy === "check") {
          lockSerial += 1;
          busy = kind;
          broadcast({ type: "detect-cancelled" });
          return true;
        }
        sendJson(res, { error: "操作进行中", message: BUSY_MESSAGES[busy] }, 409);
        return false;
      }
      lockSerial += 1;
      busy = kind;
      return true;
    },
    busyKind: () => busy,
    lockSerial: () => lockSerial,
    releaseLock: (serial) => {
      if (serial !== void 0 && serial !== lockSerial) return;
      busy = false;
      lockSerial += 1;
    },
    getRuntime,
    ipIntelFetcher,
    browserPolicies,
    markPendingRecheckIfKnown: () => {
      if (lastDetectScore !== null) pendingRecheck = lastDetectScore;
    },
    checkEventConsumer: (e) => {
      if (e.type === "detect-done") {
        void recordCheck(e.response.score);
      }
      broadcast(e);
      if (e.type === "detect-done") {
        lastDetectScore = e.response.score;
        if (pendingRecheck !== null) {
          broadcast({ type: "recheck", before: pendingRecheck, after: e.response.score });
          pendingRecheck = null;
        }
      }
    }
  });
}
var BUSY_MESSAGES = {
  fix: "正在启动或还原，现在还不能查，也不能改。等这次操作做完、按钮重新亮起来就可以了",
  check: "正在检测，现在还不能做别的。等检测结果出来就可以了",
  fonts: "正在还原字体，现在还不能做别的。等字体还原完就可以了"
};
var FAILED_STEP_LABELS = { environment: "环境变量", system_timezone: "系统时区", browser_policies: "浏览器策略", locale_name: "区域名称", user_languages: "语言和输入法", user_culture: "区域格式", backup_cleanup: "收起旧备份" };
function describeFailedSteps(failed) {
  return failed.map((id) => FAILED_STEP_LABELS[id] ?? id).join("、");
}
async function runPersistStep(orchestrator, res, step) {
  if (!orchestrator.tryAcquireLock(res, "fix")) return;
  res.writeHead(202);
  res.end();
  try {
    const ctx = await step.prepare?.() ?? { name: step.stepId };
    orchestrator.broadcast({ type: "step-start", stepId: step.stepId, name: ctx.name, ...ctx.target === void 0 ? {} : { target: ctx.target } });
    const outcome = await step.execute(ctx);
    if (outcome.failed) {
      orchestrator.broadcast({ type: "step-fail", stepId: step.stepId, error: outcome.error ?? "步骤失败" });
    } else {
      orchestrator.broadcast({ type: "step-ok", stepId: step.stepId });
      step.onSuccess?.(outcome);
    }
    const summary = {
      type: "summary",
      ok: outcome.failed ? 0 : 1,
      fail: outcome.failed ? 1 : 0,
      rolledBack: outcome.rolledBack,
      fatal: outcome.fatal,
      ...outcome.degraded ? { degraded: outcome.degraded } : {},
      ...outcome.notice ? { notice: outcome.notice } : {},
      ...outcome.browserChanges ? { browserChanges: outcome.browserChanges } : {}
    };
    if (step.historyName) void recordFixSummary(step.historyName, summary);
    orchestrator.broadcast(summary);
  } catch (error) {
    orchestrator.broadcast({ type: "step-fail", stepId: step.stepId, error: error instanceof Error ? error.message : String(error) });
    const summary = { type: "summary", ok: 0, fail: 1, rolledBack: false, fatal: true };
    if (step.historyName) void recordFixSummary(step.historyName, summary);
    orchestrator.broadcast(summary);
  } finally {
    orchestrator.releaseLock();
  }
}
/** 从网址参数算出目标地区和项目；开启和预览共用。 */
async function requestedTarget(orchestrator, url) {
  let requestedRegion = url.searchParams.get("region");
  if (requestedRegion !== null && requestedRegion !== "auto") parseRegionCode(requestedRegion, "explicit");
  const requestedLevel = url.searchParams.get("level") ?? void 0;
  const runtime = await orchestrator.getRuntime();
  const status = await runtime.status();
  if(url.searchParams.has("follow")){
    if(requestedRegion!=="auto"||!status.target||status.health!=="healthy")throw Error("当前配置不能自动跟随");
    const intel=await orchestrator.ipIntelFetcher();
    const region=autoRegionFromIp(intel);
    if(!region || !intel.ip || intel.multiSourceConsistent===false || region.code!==url.searchParams.get("follow"))
      throw Error("出口地区没有确认，未修改设置");
    return {...status.target,region:region.code};
  }
  if (requestedRegion === "auto") {
    const ipIntel = await orchestrator.ipIntelFetcher();
    const auto = ipIntel?.ip && ipIntel.multiSourceConsistent!==false && autoRegionFromIp(ipIntel);
    if (!auto) throw new Error(ipIntel ? `当前出口 ${ipIntel.country || "未知"} / ${ipIntel.timezone || "未知时区"} 没有匹配的内置对齐范式，请手动选择目标地区` : "无法获取出口 IP 信息，不能自动选择目标地区，请手动选择");
    requestedRegion = auto.code;
  }
  const region = resolveRegion({ explicit: requestedRegion ?? void 0, active: status.target?.region, preferred: status.preferredRegion });
  const target = resolveProtectionRequest({ currentMode: status.mode, resolvedRegion: region, level: requestedLevel, items: url.searchParams.get("items") ?? void 0, currentTarget: status.target });
  return target;
}
/** 设置改到一半时查出来的不准，先不让查，并说明什么时候能查。 */
function refuseWhileFixing(orchestrator, res) {
  if (orchestrator.busyKind() !== "fix") return false;
  sendJson(res, { error: "操作进行中", message: BUSY_MESSAGES.fix }, 409);
  return true;
}
async function handlePreview(orchestrator, res, url) {
  if (refuseWhileFixing(orchestrator, res)) return;
  try {
    const target = await requestedTarget(orchestrator, url);
    sendJson(res, await (await orchestrator.getRuntime()).preview(target));
  } catch (error) {
    sendJson(res, { error: "preview_failed", message: error instanceof Error ? error.message : String(error) }, 400);
  }
}
const BROWSER_OPTIONS_FILE = "browser-options.json";
const BROWSER_IDS = ["firefox","brave","chrome","edge"];
let browserOptionsQueue = Promise.resolve();
async function inspectBrowserOptions(orchestrator) {
  const adapters=orchestrator.browserPolicies;
  const runtime=await orchestrator.getRuntime();
  const chromium=typeof runtime.chromiumStatus==="function";
  const [installed,owned]=chromium ? await Promise.all([
    findPreviewBrowsers(),runtime.chromiumStatus()
  ]) : [[],{}];
  const availability = await Promise.all(BROWSER_IDS.map(async id=>{
    if (id==="chrome" || id==="edge") {
      return [id,chromium && installed.some(name=>name.toLowerCase()===id),!!owned[id]];
    }
    const adapter = adapters?.[id];
    if (!adapter) return [id,false,false];
    const checks = await Promise.allSettled([
      adapter.available?.() ?? true, adapter.hasRestore?.() ?? false
    ]);
    return [id,checks[0].status==="fulfilled" && checks[0].value===true,checks[1].status==="fulfilled" && checks[1].value===true];
  }));
  const configurable = availability.filter(([,canSet])=>canSet).map(([id])=>id);
  const canRestoreByBrowser = Object.fromEntries(availability.map(([id,,canRestore])=>[id,canRestore]));
  const webAvailable = configurable.includes("brave") && !!adapters?.brave?.web;
  const webRecoverable = await Promise.resolve(adapters?.brave?.web?.hasRestore?.()).catch(()=>false);
  const braveUiRecoverable = canRestoreByBrowser.brave;
  const firefoxUiRecoverable = canRestoreByBrowser.firefox;
  const firefoxWebRecoverable = await Promise.resolve(adapters?.firefox?.web?.hasRestore?.()).catch(()=>false);
  const rtcByBrowser = Object.fromEntries(await Promise.all(BROWSER_IDS.map(async id=>{
    const rtc = adapters?.[id]?.webrtc;
    return [id,{available:configurable.includes(id) && !!rtc,
      canRestore:!!await Promise.resolve(rtc?.hasRestore?.()).catch(()=>false)}];
  })));
  canRestoreByBrowser.firefox ||= !!firefoxWebRecoverable || rtcByBrowser.firefox.canRestore;
  canRestoreByBrowser.brave = braveUiRecoverable || !!webRecoverable || rtcByBrowser.brave.canRestore;
  const chromiumWeb = Object.fromEntries(await Promise.all(["chrome","edge"].map(async id=>{
    const web = adapters?.[id]?.web;
    const canRestore = !!await Promise.resolve(web?.hasRestore?.()).catch(()=>false);
    canRestoreByBrowser[id] ||= canRestore || rtcByBrowser[id].canRestore;
    return [id,{available:configurable.includes(id) && !!web,canRestore}];
  })));
  const path = join(templatesFolder(), BROWSER_OPTIONS_FILE);
  let raw={};
  try {
    raw=JSON.parse(await readFile2(path,"utf8"));
    if(!raw || typeof raw.firefox!=="boolean" || BROWSER_IDS.some(id=>
        raw[id]!==undefined && typeof raw[id]!=="boolean") ||
       (raw.braveWebTrial!==undefined && typeof raw.braveWebTrial!=="boolean")) {
      throw Error("浏览器开关文件损坏，暂未应用浏览器设置");
    }
  } catch (error) {
    if(error.code!=="ENOENT") throw error;
  }
  const replacements = {firefox:raw.replacement ?? null,brave:raw.braveReplacement ?? null};
  if (Object.values(replacements).some(chosen=>chosen!==null && (typeof chosen!=="string" || !/^[a-f0-9]{64}$/.test(chosen)))) {
    throw Error("浏览器的替换选择无效");
  }
  return {
    configurable, enabled:Object.fromEntries(BROWSER_IDS.map(id=>[id,raw[id] ?? true])),
    canRestoreByBrowser, replacements,
    braveWeb:{ available:webAvailable, enabled:raw.braveWebTrial===true, canRestore:!!webRecoverable },
    braveUiRecoverable, firefoxUiRecoverable, rtcByBrowser, chromiumWeb,
    firefoxWeb:{available:configurable.includes("firefox") && !!adapters?.firefox?.web, canRestore:!!firefoxWebRecoverable}
  };
}
async function handleBrowserOptions(orchestrator, method, res, url) {
  try {
    const adapters = orchestrator.browserPolicies;
    const runtime = await orchestrator.getRuntime();
    if (method==="GET" && url.searchParams.get("action")==="restore-preview") {
      if (refuseWhileFixing(orchestrator,res)) return;
      const id=url.searchParams.get("browser");
      const adapter=adapters?.[id];
      if (!adapter?.forcePreview) return sendJson(res,{conflict:null});
      const preview=await adapter.forcePreview();
      return sendJson(res,{conflict:preview?.revision ? preview : null});
    }
    if (method === "POST") {
      if (refuseWhileFixing(orchestrator, res)) return;
      const id = url.searchParams.get("browser");
      const enabled = url.searchParams.get("enabled");
      const action = url.searchParams.get("action");
      const revision = url.searchParams.get("revision");
      const item = url.searchParams.get("item");
      const nativeChromium = (id==="chrome" || id==="edge") && typeof runtime.restoreChromium==="function";
      if (!BROWSER_IDS.includes(id) || (!adapters?.[id] && !nativeChromium)) {
        return sendJson(res, {message:"这个浏览器暂不可用"},400);
      }
      if (action === "restore-anyway") {
        const adapter=adapters?.[id];
        if(!adapter?.forceRestore || !revision || !/^[a-f0-9]{64}$/.test(revision)) {
          return sendJson(res,{message:"单项还原确认已失效"},400);
        }
        if(!orchestrator.tryAcquireLock(res,"fix"))return;
        try {
          const outcome=await adapter.forceRestore(revision);
          return sendJson(res,{outcome});
        } finally {orchestrator.releaseLock();}
      }
      if (action === "restore") {
        if (!orchestrator.tryAcquireLock(res, "fix")) return;
        try {
          const extra = await runBrowserChanges(orchestrator, "restore", undefined, id, item);
          const native = nativeChromium && !["web","webrtc"].includes(item)
            ? [{id,...await runtime.restoreChromium(id)}] : [];
          const browserChanges = [...native,...(extra ?? [])];
          return sendJson(res, {...await inspectBrowserOptions(orchestrator), browserChanges});
        } finally { orchestrator.releaseLock(); }
      }
      const webTrial = action==="try-web" || action==="cancel-web";
      if (webTrial && (id!=="brave" || !adapters.brave.web)) {
        return sendJson(res,{message:"网页语言这一项暂不可用"},400);
      }
      if (!webTrial && (action === "replace" ? nativeChromium || !revision || !/^[a-f0-9]{64}$/.test(revision)
        : action === "keep" ? false : enabled !== "1" && enabled !== "0")) {
        return sendJson(res, {message:"浏览器选择无效"},400);
      }
      const save = browserOptionsQueue.then(async () => {
        const options = await inspectBrowserOptions(orchestrator);
        if (!options.configurable.includes(id)) throw Error("没有找到这个浏览器");
        if (enabled!==null) options.enabled[id]=enabled==="1";
        if (action==="replace" || action==="keep") options.replacements[id]=action==="replace" ? revision : null;
        await writeTemplateFile(BROWSER_OPTIONS_FILE,{
          ...options.enabled,replacement:options.replacements.firefox,braveReplacement:options.replacements.brave,
          braveWebTrial:webTrial ? action==="try-web" : options.braveWeb.enabled
        });
      });
      browserOptionsQueue = save.catch(() => {});
      await save;
    }
    await browserOptionsQueue;
    sendJson(res, await inspectBrowserOptions(orchestrator));
  } catch (error) {
    sendJson(res, {message:error.message},400);
  }
}
async function readTemplateBrowsers(adapters) {
  const values={};
  await Promise.all(BROWSER_IDS.map(async id=>{
    const adapter=adapters?.[id];
    if(!adapter)return;
    try{
      if(adapter.available && !await adapter.available())return;
      if(adapter.snapshotItems){
        const items=await adapter.snapshotItems();
        for(const [k,v] of Object.entries(items))values[id+"."+k]=v;
        return;
      }
      for(const [k,service] of [["application_locale",adapter],["accept_language",adapter.web],["webrtc",adapter.webrtc]]){
        const value=await service?.snapshot?.();
        if(value!==undefined)values[id+"."+k]=value;
      }
    }catch{} // Absent values default to transaction originals, never an instruction to clear.
  }));
  return values;
}
async function runBrowserChanges(orchestrator, method, target, only, onlyItem, plan={}) {
  const adapters = orchestrator.browserPolicies;
  if (!adapters || method === "apply" && target.mode === "custom" && !target.steps.includes("browser_policies")) return undefined;
  const ids = only ? [only] : BROWSER_IDS;
  let options;
  if (method === "apply") {
    await browserOptionsQueue;
    try {
      options = await inspectBrowserOptions(orchestrator);
    } catch {
      return ids.filter(id=>adapters[id]).map(id=>({id,state:"failed_unsure",reason:"无法读取浏览器设置选择"}));
    }
  }
  const results = await Promise.all(ids.map(async id=>{
    const adapter=adapters[id];
    if (!adapter) return null;
    const one = async (id, service, item) => {
      if(!service?.[method]) return null;
      try {
        const result=method==="apply" ? await service.apply(target,item ? null : options.replacements[id])
          : await service.restore(plan[id+"."+(item==="web"?"accept_language":item??"application_locale")]);
        return (!only || !onlyItem) && result.state==="nothing_to_restore" ? null : {id,...(item ? {item} : {}),...result};
      } catch {
        return {id,...(item ? {item} : {}),state:"failed_unsure"};
      }
    };
    try {
      if (method==="apply") {
        if(!options.configurable.includes(id)) return null;
        if(!options.enabled[id]) return {id,state:"disabled"};
        const ui=await one(id,adapter);
        const web=id!=="brave" || options.braveWeb.enabled ? await one(id,adapter.web,"web") : null;
        const rtc=await one(id,adapter.webrtc,"webrtc");
        return [ui,web,rtc];
      }
      const rtc=!onlyItem || onlyItem==="webrtc" ? await one(id,adapter.webrtc,"webrtc") : null;
      const web=!onlyItem || onlyItem==="web" ? await one(id,adapter.web,"web") : null;
      const ui=onlyItem==="web" || onlyItem==="webrtc" ? null : await one(id,adapter);
      return [ui,web,rtc];
    } catch {
      return {id,state:"failed_unsure"};
    }
  }));
  const changes = results.flat().filter(Boolean);
  return changes.length ? changes : undefined;
}




async function handleFixOn(orchestrator, res, url) {
  const requestedRegion = url.searchParams.get("region");
  if (requestedRegion !== null && requestedRegion !== "auto") parseRegionCode(requestedRegion, "explicit");
  await runPersistStep(orchestrator, res, {
    stepId: "persist",
    historyName: "persist-on",
    prepare: async () => {
      const target = await requestedTarget(orchestrator, url);
      return { name: `切换到 ${target.mode} / ${target.region}`, target };
    },
    execute: async ({ target }) => {
      const followFrom=url.searchParams.has("follow")?JSON.parse(url.searchParams.get("from")):undefined;
      if(url.searchParams.has("follow")&&!followFrom)throw Error("跟随缺少原配置");
      const runtime = await orchestrator.getRuntime();
      let chromiumBrowserIds;
      if (typeof runtime.chromiumStatus==="function") {
        try {
          await browserOptionsQueue;
          const options=await inspectBrowserOptions(orchestrator);
          chromiumBrowserIds=["chrome","edge"].filter(id=>options.configurable.includes(id) && options.enabled[id]);
        } catch {
          chromiumBrowserIds=[];
        }
      }
      const chromiumModernIds = (chromiumBrowserIds ?? []).filter(id=>orchestrator.browserPolicies?.[id]?.webrtc);
      const result = await runtime.protect(target, { chromiumBrowserIds,chromiumModernIds,followFrom,profileRevision:url.searchParams.get("revision")||undefined,confirmedOriginals: url.searchParams.get("confirm") === "1", replaceStaleBackup: url.searchParams.get("replace") === "1" });
      const failed = result.kind === "compensated" || result.kind === "recovery_required";
      const degraded = result.kind === "degraded" ? result.degraded.map((reason) => reason.slot) : void 0;
      const browserChanges = failed ? undefined : await runBrowserChanges(orchestrator, "apply", target);
      return {
        failed,
        rolledBack: result.kind === "compensated",
        fatal: result.kind === "recovery_required",
        ...failed ? { error: result.kind === "compensated" ? result.notice === void 0 ? "没有改成功，设置已全部退回" : `没有改成功，设置已退回。${result.notice}` : "没有改完，请点“继续恢复”" } : {},
        ...degraded ? { degraded } : {},
        browserChanges
      };
    },
    onSuccess: () => {
      orchestrator.markPendingRecheckIfKnown();
      setImmediate(() => {
        void Promise.resolve(detectRunningBrowsers()).then((running) => {
          orchestrator.broadcast({ type: "browser-hint", running });
        });
      });
    }
  });
}
/** 模板：自带的“标准”和“深度”不能改也不能删，但可以排序、设为默认。用户的存成 user:名字。 */
var TEMPLATE_LIMIT = 50;
var BUILT_IN_TEMPLATES = ["standard", "deep"];
var RESERVED_TEMPLATE_NAMES = ["标准", "深度", "自定义"];
/** 专门的文件夹：一个模板一个文件，另有一个 list.json 记顺序、默认、地区。平时都在界面上操作，不用进来。 */
var templatesFolder = () => join(defaultPersistRoot(process.env), "templates");
var TEMPLATE_FILE = /^模板-.+\.json$/u;
/** 模板名里可能有 Windows 不许当文件名的字符，换成 %编号。真正的名字以文件里写的为准。 */
var templateFile = (name) => `模板-${name.replace(/[<>:"/\\|?*%]/gu, (c) => `%${c.charCodeAt(0).toString(16)}`)}.json`;
var sameName = (a, b) => a.toLowerCase() === b.toLowerCase();
var validTemplate = (item) => typeof item?.name === "string" && item.name.trim() === item.name && item.name.length > 0 && item.name.length <= 30 && !/[\u0000-\u001f]/u.test(item.name) && !RESERVED_TEMPLATE_NAMES.includes(item.name) && Array.isArray(item.items) && item.items.length > 0 && new Set(item.items).size === item.items.length && item.items.every((name) => Object.hasOwn(CUSTOM_ITEMS, name));
/** 顺序和默认只认得现有的模板；缺的补在最后，默认不在了就用“标准”。 */
function knownRegion(code) {
  if (code === "auto") return true;
  try {
    return typeof code === "string" && Boolean(parseRegionCode(code, "explicit"));
  } catch {
    return false;
  }
}
function tidyTemplates({ templates, order, defaultId, region, guideSeen, background, remindOff, remindedAt, helpOff, dark, trayTipSeen }) {
  const ids = [...BUILT_IN_TEMPLATES, ...templates.map((item) => `user:${item.name}`)];
  const kept = [...new Set(Array.isArray(order) ? order : [])].filter((id) => ids.includes(id));
  return { templates, order: [...kept, ...ids.filter((id) => !kept.includes(id))], defaultId: ids.includes(defaultId) ? defaultId : "standard", region: knownRegion(region) ? region : "auto", guideSeen: guideSeen === true, background: background === true, remindOff: remindOff === true, remindedAt: Number.isFinite(remindedAt) ? remindedAt : 0, helpOff: helpOff === true, dark: dark === true, trayTipSeen: trayTipSeen === true };
}
async function readTemplateFile(file, valid) {
  const path = join(templatesFolder(), file);
  let text;
  try {
    text = await readFile2(path, "utf8");
  } catch (error) {
    if (error?.code === "ENOENT") return null;
    throw error;
  }
  try {
    const value = JSON.parse(text);
    if (valid(value)) return value;
  } catch {
  }
  // 文件坏了：改名留着，不影响别的模板
  await rename2(path, `${path}.${Date.now()}.bad`);
  return "broken";
}
async function writeTemplateFile(file, value) {
  await mkdir2(templatesFolder(), { recursive: true });
  const path = join(templatesFolder(), file);
  const temporary = `${path}.${randomUUID()}.tmp`;
  await writeFile2(temporary, JSON.stringify(value, null, 2), "utf8");
  await rename2(temporary, path);
}
async function readTemplates() {
  let files;
  try {
    files = (await readdir(templatesFolder())).filter((file) => TEMPLATE_FILE.test(file)).sort();
  } catch (error) {
    if (error?.code !== "ENOENT") throw error;
    files = [];
  }
  let broken = false;
  const templates = [];
  // 每批并发读取，按原文件顺序去重。限制同时打开的文件数。
  for (let i = 0; i < files.length; i += 8) {
    const batch = files.slice(i, i + 8);
    const items = await Promise.all(batch.map(file => readTemplateFile(file, validTemplate)));
    for (const [j, item] of items.entries()) {
      const file = batch[j];
    if (item === "broken") broken = true;
    else if (item !== null && !templates.some((old) => sameName(old.name, item.name))) templates.push({ name: item.name, items: item.items, file });
    }
  }
  const list = await readTemplateFile("list.json", (value) => typeof value === "object" && value !== null && !Array.isArray(value));
  if (list === "broken") broken = true;
  return { ...tidyTemplates({ ...list === "broken" ? {} : list, templates }), broken };
}
var saveTemplateList = ({ order, defaultId, region, guideSeen, background, remindOff, remindedAt, helpOff, dark, trayTipSeen }) => writeTemplateFile("list.json", { order, defaultId, region, guideSeen, background, remindOff, remindedAt, helpOff, dark, trayTipSeen });
var sendTemplates = (res, book) => sendJson(res, { ...book, templates: book.templates.map(({ name, items }) => ({ name, items })) });
var templateQueue = Promise.resolve();
function handleTemplates(res, method, url) {
  const work = templateQueue.then(async () => {
    const book = await readTemplates();
    if (method === "GET") return sendTemplates(res, book);
    const reject = (message) => sendJson(res, { error: "invalid_template", message }, 400);
    const get = (key) => url.searchParams.get(key) ?? "";
    const { templates, order } = book;
    let unused = null;
    const action = get("action");
    const id = get("id");
    if (action === "save") {
      const item = { name: get("name").trim(), items: Object.keys(CUSTOM_ITEMS).filter((name) => get("items").split(",").includes(name)) };
      if (item.items.length === 0) return reject("至少要勾选一项");
      if (item.items.includes("only_language") && !item.items.includes("languages")) return reject("“只留目标语言”要和“语言列表”一起勾");
      if (!validTemplate(item)) return reject("名字要 1 到 30 个字，不能叫“标准”“深度”或“自定义”");
      const index = templates.findIndex((old) => `user:${old.name}` === id);
      if (id !== "" && index < 0) return reject("没有找到要修改的模板");
      if (templates.some((old, i) => i !== index && sameName(old.name, item.name))) return reject("已经有同名的模板，请换个名字");
      if (index < 0) {
        if (templates.length >= TEMPLATE_LIMIT) return reject(`最多存 ${TEMPLATE_LIMIT} 个模板`);
        await writeTemplateFile(templateFile(item.name), item);
        templates.push(item);
      } else {
        const { file } = templates[index];
        const renamed = !sameName(templates[index].name, item.name);
        const nextFile = renamed ? templateFile(item.name) : file;
        await writeTemplateFile(nextFile, item);
        if (nextFile !== file) unused = file;
        templates[index] = item;
        order[order.indexOf(id)] = `user:${item.name}`;
        if (book.defaultId === id) book.defaultId = `user:${item.name}`;
      }
    } else if (action === "guide") book.guideSeen = true;
    else if (action === "traytip") book.trayTipSeen = true;
    else if (action === "remind") {
      if (id !== "on" && id !== "off") return reject("提醒只能选开或关");
      book.remindOff = id === "off";
    } else if (action === "reminded") book.remindedAt = Date.now();
    else if (action === "help") {
      if (id !== "on" && id !== "off") return reject("问号说明只能选开或关");
      book.helpOff = id === "off";
    }
    else if (action === "dark") {
      if (id !== "on" && id !== "off") return reject("颜色只能选亮或暗");
      book.dark = id === "on";
    }
    else if (action === "background") {
      if (id !== "on" && id !== "off") return reject("不认识的操作");
      book.background = id === "on";
    }
    else if (action === "region") {
      if (!knownRegion(id)) return reject("不认识的地区");
      book.region = id;
    } else if (!order.includes(id)) return reject("没有找到这个模板");
    else if (action === "delete") {
      if (BUILT_IN_TEMPLATES.includes(id)) return reject("自带的模板不能删除");
      unused = templates.splice(templates.findIndex((old) => `user:${old.name}` === id), 1)[0].file;
    } else if (action === "default") book.defaultId = id;
    else if (action === "up" || action === "down") {
      const from = order.indexOf(id);
      const to = Math.min(order.length - 1, Math.max(0, from + (action === "up" ? -1 : 1)));
      order.splice(to, 0, order.splice(from, 1)[0]);
    } else return reject("不认识的操作");
    const next = tidyTemplates(book);
    // 先存好新的，再删旧文件；中途断电最多多出一个模板，不会丢
    await saveTemplateList(next);
    if (unused !== null) await rm(join(templatesFolder(), unused), { force: true });
    sendTemplates(res, next);
  });
  templateQueue = work.catch(() => void 0);
  return work;
}
async function handlePrecheck(orchestrator, res) {
  if (refuseWhileFixing(orchestrator, res)) return;
  sendJson(res, await (await orchestrator.getRuntime()).inspectOriginals());
}
async function handleOffPreview(orchestrator, res) {
  if (refuseWhileFixing(orchestrator, res)) return;
  sendJson(res, await (await orchestrator.getRuntime()).inspectRestore());
}
async function handleFixOff(orchestrator, res, url) {
  await runPersistStep(orchestrator, res, {
    stepId: "persist",
    historyName: "persist-off",
    prepare: async () => ({ name: "还原日常配置" }),
    execute: async () => {
      let browserPlan;
      const result = await (await orchestrator.getRuntime()).restore({ onBrowserPlan:plan=>{browserPlan=plan}, keepUserChanges: url.searchParams.get("mine") !== "discard",profileRevision:url.searchParams.get("revision")||undefined,transactionOnly:url.searchParams.get("backup")==="1" });
      const failed = result.kind === "recovery_required";
      const browserChanges = failed ? undefined : await runBrowserChanges(orchestrator, "restore",undefined,undefined,undefined,browserPlan);
      return {
        failed,
        rolledBack: false,
        fatal: failed,
        notice: result.notice,
        browserChanges,
        ...failed ? { error: `这些还没还原：${describeFailedSteps(result.failed)}。这不正常，是软件出了毛病。请点“继续恢复”；还不行，就点“遇到问题？有想法？”反馈` } : {}
      };
    },
    onSuccess: () => orchestrator.markPendingRecheckIfKnown()
  });
}
async function handleRecover(orchestrator, res) {
  await runPersistStep(orchestrator, res, {
    stepId: "persist",
    historyName: "persist-recover",
    prepare: async () => ({ name: "继续恢复" }),
    execute: async () => {
      const result = await (await orchestrator.getRuntime()).recover();
      const failed = result.kind === "recovery_required";
      return {
        failed,
        rolledBack: false,
        fatal: failed,
        notice: result.notice,
        ...failed ? { error: `这些还没恢复：${describeFailedSteps(result.failed)}。这不正常，是软件出了毛病。请重启电脑，再点一次“继续恢复”；还不行，就点“遇到问题？有想法？”反馈` } : {}
      };
    }
  });
}
async function handleCheckStart(orchestrator, res, url) {
  if (!orchestrator.tryAcquireLock(res, "check")) return;
  const token = orchestrator.lockSerial();
  const current = () => orchestrator.lockSerial() === token;
  res.writeHead(202);
  res.end();
  try {
    orchestrator.broadcast({ type: "phase", label: "正在获取 IP 情报…" });
    const status = await (await orchestrator.getRuntime()).status();
    if (!current()) return;
    const ipIntel = await orchestrator.ipIntelFetcher();
    if (!current()) return;
    const requested = url?.searchParams?.get("region") ?? null;
    let target = null;
    if (requested === "auto" || requested === null) {
      target = autoRegionFromIp(ipIntel);
    } else {
      target = getTargetRegion(parseRegionCode(requested, "explicit"));
    }
    if (!target) target = getTargetRegion(status.target?.region ?? status.preferredRegion);
    await runDetection(target.code, target.timezone, target.lang, ipIntel, (event) => {
      if (current()) orchestrator.checkEventConsumer(event);
    });
  } catch (error) {
    if (current()) orchestrator.broadcast({ type: "detect-error", error: error instanceof Error ? error.message : String(error) });
  } finally {
    orchestrator.releaseLock(token);
  }
}
/** 上次没做完时，查记录里还有哪几项没还原好。读不到就不写，不影响查状态。 */
async function unfinishedSteps(status) {
  if (status.health !== "recovery_required") return [];
  try {
    const root = defaultPersistRoot(process.env), journal = await new TransactionJournalRepository(root, statePaths(root).journal).read();
    const done = journal?.kind === "restore" ? ["verified"] : ["planned", "compensated"];
    const left = (journal?.steps ?? []).filter((step) => !done.includes(step.phase)).map((step) => step.id);
    // 收起旧备份不是电脑设置，别的都好了才单独提它
    const settings = left.filter((id) => id !== "backup_cleanup");
    return (settings.length ? settings : left).map((id) => FAILED_STEP_LABELS[id] ?? id);
  } catch {
    return [];
  }
}
var REMIND_AFTER = 3 * 864e5;
/** 从操作记录里找这一次是什么时候开启的；中途换模板不重新算。找不到就返回 null。 */
async function enabledSince() {
  let since = null;
  for (const record of await readHistory(500)) {
    if (["persist-off", "persist-recover"].includes(record.action) && record.outcome === "ok") break;
    if (record.action === "persist-on" && ["ok", "degraded"].includes(record.outcome)) since = Date.parse(record.timestamp);
  }
  return Number.isFinite(since) ? since : null;
}
/** 开满 3 天还没还原、3 天内没提醒过、提醒没关，才要提醒。 */
async function handleReminder(orchestrator, res) {
  let days = 0, due = false;
  if (!orchestrator.busyKind() && (await (await orchestrator.getRuntime()).status()).mode !== "daily") {
    const since = await enabledSince(), { remindedAt, remindOff } = await readTemplates(), now = Date.now();
    // 时钟往回调过时，按没提醒过算
    const last = remindedAt <= now ? remindedAt : 0;
    if (since !== null) days = Math.floor((now - since) / 864e5);
    due = !remindOff && since !== null && now - since >= REMIND_AFTER && now - last >= REMIND_AFTER;
  }
  sendJson(res, { due, days });
}
let cachedIsAdmin, adminPending;
function checkIsAdmin() {
  return adminPending ??= readAdmin().finally(() => { adminPending = undefined; });
}
function readAdmin() {
  if (cachedIsAdmin !== undefined) return Promise.resolve(cachedIsAdmin);
  return new Promise((resolve) => {
    const child = spawn("powershell.exe", [
      "-NoProfile", "-NonInteractive", "-Command",
      "$p=New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent());if($p.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)){'true'}else{'false'}"
    ], { windowsHide: true });
    let out = "";
    child.stdout.on("data", (chunk) => { out += chunk; });
    child.on("error", () => resolve(undefined));
    child.on("close", (code) => {
      const value = code === 0 ? out.trim() : "";
      if (value === "true" || value === "false") { cachedIsAdmin = value === "true"; resolve(cachedIsAdmin); }
      else resolve(undefined);
    });
  });
}
async function handleStatus(orchestrator, res, fast = false) {
  // 前后各看一次：读的过程中开始或结束的操作也算进行中
  const before = orchestrator.busyKind();
  const [status, isAdmin] = await Promise.all([orchestrator.getRuntime().then(runtime => runtime.status()), fast ? cachedIsAdmin : checkIsAdmin()]);
  const unfinished = before ? {} : { unfinished: await unfinishedSteps(status) };
  sendJson(res, { ...status, isAdmin, busy: before || orchestrator.busyKind(), ...unfinished });
}
async function handleIpNow(orchestrator, res) {
  let ipIntel = null;
  try { ipIntel = await orchestrator.ipIntelFetcher(); } catch {}
  if (!ipIntel) { sendJson(res, { ok: false, ip: null, country: null, timezone: null, region: null }); return; }
  const matched = autoRegionFromIp(ipIntel);
  sendJson(res, { ok: true, consistent:ipIntel.multiSourceConsistent!==false, ip: ipIntel.ip || null, country: ipIntel.country || null, timezone: ipIntel.timezone || null, region: matched ? matched.code : null });
}
var NODE_CHECK_URLS = Object.freeze({
  ipinfo: "https://ipinfo.io/",
  scamalytics: "https://scamalytics.com/",
  browserleaks: "https://browserleaks.com/webrtc"
});
function handleOpenNodeCheckSite(site, res) {
  if (!Object.prototype.hasOwnProperty.call(NODE_CHECK_URLS, site)) {
    sendJson(res, { ok: false, message: "只能打开固定的三个体检网站" }, 400);
    return;
  }
  try {
    const url = NODE_CHECK_URLS[site];
    const child = process.platform === "win32"
      ? spawn("explorer.exe", [url], { detached: true, stdio: "ignore", windowsHide: true })
      : spawn("xdg-open", [url], { detached: true, stdio: "ignore" });
    child.on("error", () => {});
    child.unref();
    sendJson(res, { ok: true });
  } catch (error) {
    sendJson(res, { ok: false, message: "没能打开浏览器" }, 500);
  }
}
async function handleHistory(res) {
  sendJson(res, await readHistory(10));
}
function handleRegions(res) {
  sendJson(res, {
    default: "auto",
    regions: [{ code: "auto", name: "自动（按当前出口）" }, ...Object.values(TARGET_REGIONS).map((r) => ({ code: r.code, name: r.name }))]
  });
}
async function handleFontsStatus(orchestrator, res) {
  sendJson(res, { ...await orchestrator.getFontFix().status(), removalEnabled: false });
}
var FONT_ASSET_NAME = "envalign-noto-sans-sc.woff2";
var FONT_ASSET_SHA256 = "C3BED59129B34D5F5B6BDCAE207748491DC0A919E4F0BBE8108B156BC7E9A2D9";
var GUI_ASSETS = Object.freeze({
  "app.css": "text/css; charset=utf-8",
  "app.js": "application/javascript; charset=utf-8",
  "renderers.js": "application/javascript; charset=utf-8",
  "state.js": "application/javascript; charset=utf-8"
});
async function readBundledAsset(directory, name) {
  const candidates = [
    fileURLToPath(new URL(`../assets/${directory}/${name}`, import.meta.url)),
    fileURLToPath(new URL(`../../assets/${directory}/${name}`, import.meta.url))
  ];
  for (const candidate of candidates) {
    try {
      return await readFile2(candidate);
    } catch {
    }
  }
  return void 0;
}
async function serveGuiAsset(res, name) {
  const body = await readBundledAsset("gui", name);
  if (!body) {
    res.writeHead(404, { "Cache-Control": "no-store" });
    res.end("Not found");
    return;
  }
  const etag = createHash2("sha256").update(body).digest("hex");
  res.writeHead(200, {
    "Content-Type": GUI_ASSETS[name],
    "Content-Length": body.byteLength,
    "Cache-Control": "no-cache",
    "ETag": `"${etag}"`,
    "Cross-Origin-Resource-Policy": "same-origin"
  });
  res.end(body);
}
async function serveFont(res) {
  const body = await readBundledAsset("fonts", FONT_ASSET_NAME);
  if (!body) {
    res.writeHead(404, { "Cache-Control": "no-store" });
    res.end("Not found");
    return;
  }
  res.writeHead(200, {
    "Content-Type": "font/woff2",
    "Content-Length": body.byteLength,
    "Cache-Control": "public, max-age=31536000, immutable",
    "ETag": `"${FONT_ASSET_SHA256}"`,
    "Cross-Origin-Resource-Policy": "same-origin"
  });
  res.end(body);
}
async function handleFontsRestore(orchestrator, res) {
  if (!orchestrator.tryAcquireLock(res, "fonts")) return;
  res.writeHead(202);
  res.end();
  try {
    orchestrator.broadcast({ type: "step-start", stepId: "fonts", name: "还原中文字体" });
    const result = await orchestrator.getFontFix().restore();
    if (!result.ok) {
      orchestrator.broadcast({ type: "step-fail", stepId: "fonts", error: result.error });
      orchestrator.broadcast({ type: "summary", ok: 0, fail: 1, rolledBack: false, fatal: true });
    } else {
      orchestrator.broadcast({ type: "step-ok", stepId: "fonts" });
      orchestrator.broadcast({ type: "summary", ok: 1, fail: 0, rolledBack: false, fatal: false });
    }
    void recordFontAction("font-restore");
  } catch (error) {
    orchestrator.broadcast({ type: "step-fail", stepId: "fonts", error: error instanceof Error ? error.message : String(error) });
    orchestrator.broadcast({ type: "summary", ok: 0, fail: 1, rolledBack: false, fatal: true });
  } finally {
    orchestrator.releaseLock();
  }
}
// ── 诊断包：先收集给用户看，点了保存才写文件 ──
async function readSmallJson(req) {
  const parts = [];
  let size = 0;
  for await (const part of req) {
    size += part.length;
    // 字数不限；这里只防内存被撑爆，64 MB 相当于两千万字
    if (size <= 64 * 1024 * 1024) parts.push(part);
  }
  if (size > 64 * 1024 * 1024) throw new Error("填的内容超过 64 MB，软件放不下。请存成文件，用“添加文件”附上");
  const body = parts.length === 0 ? {} : JSON.parse(Buffer.concat(parts).toString("utf8"));
  if (typeof body !== "object" || body === null || Array.isArray(body)) throw new Error("内容格式不对");
  return body;
}
function createDiagnostics(orchestrator) {
  let pack = null;
  let saved = null;
  return {
    async prepare(req, res) {
      let body;
      try {
        body = await readSmallJson(req);
      } catch (error) {
        return sendJson(res, { error: "bad_request", message: error instanceof Error ? error.message : String(error) }, 400);
      }
      const kind = orchestrator.busyKind();
      pack = null;
      await clearAttachments();
      const attachments = Array.isArray(body.attachments) ? body.attachments : [];
      try {
        pack = await buildPackage({
          getStatus: async () => (await orchestrator.getRuntime()).status(),
          busy: kind ? { fix: "启动或还原", check: "检测", fonts: "还原字体" }[kind] ?? kind : "",
          note: body.note,
          idea: body.idea === true,
          pageErrors: Array.isArray(body.pageErrors) ? body.pageErrors : [],
          attachments
        });
      } catch (error) {
        return sendJson(res, { error: "prepare_failed", message: error instanceof Error ? error.message : String(error) }, 400);
      }
      saved = null;
      sendJson(res, { id: pack.id, fileName: pack.fileName, size: formatSize(pack.zipSize), hidden: pack.hidden, attachments: pack.attachments.map(({ name, size }) => ({ name, size: formatSize(size) })), files: pack.files.map(({ name, what, text, data }) => ({ name, what, text, size: formatSize(data.length) })) });
    },
    async scan(res) {
      const { problems } = await scan({ getStatus: async () => (await orchestrator.getRuntime()).status(), busy: orchestrator.busyKind() });
      sendJson(res, { problems: problems.map(({ cause, fix }) => ({ cause, fix })) });
    },
    /** 只认刚刚给用户看过的那一份。 */
    current(res, url) {
      if (pack !== null && url.searchParams.get("id") === pack.id) return pack;
      sendJson(res, { error: "expired", message: "这份内容已经过期，请重新打开“遇到问题？”" }, 409);
      return null;
    },
    /** 附件一个一个传过来，先放临时文件夹。 */
    async attach(req, res, url) {
      const current = this.current(res, url);
      if (current === null) return;
      try {
        await receiveAttachment(current, Number(url.searchParams.get("index")), req);
        sendJson(res, { ok: true });
      } catch (error) {
        if (res.destroyed) return;
        sendJson(res, { error: "attach_failed", message: error?.code === "ENOSPC" ? "磁盘满了，附件放不下" : `附件没放成：${error instanceof Error ? error.message : String(error)}` }, 400);
      }
    },
    ready(res, current) {
      if (attachmentsReady(current)) return true;
      sendJson(res, { error: "attachments_missing", message: "附件还没有放全，请再点一次保存" }, 409);
      return false;
    },
    async save(res, url) {
      const current = this.current(res, url);
      if (current === null || !this.ready(res, current)) return;
      try {
        saved = await savePackage(current);
        // 存好就弹出文件夹，免得找不到
        revealFile(saved);
        await saveDraft(null).catch(() => void 0);
        sendJson(res, { path: saved });
      } catch (error) {
        const exists = error?.code === "EEXIST";
        void logOperation("ERROR", `诊断包没存成：${error instanceof Error ? error.message : String(error)}`);
        sendJson(res, { error: "save_failed", message: exists ? "这一份已经存过了" : error?.code === "ENOSPC" ? "磁盘满了，存不下。请清出一些空间再试" : "没能存到桌面。请改点“存到下载文件夹”" }, 500);
      }
    },
    async download(res, url) {
      const current = this.current(res, url);
      if (current === null || !this.ready(res, current)) return;
      res.writeHead(200, {
        "Content-Type": "application/zip",
        "Content-Length": current.zipSize,
        "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(current.fileName)}`,
        "Cache-Control": "no-store"
      });
      await sendPackage(current, res).catch(() => void 0);
    },
    async draft(req, res) {
      try {
        await saveDraft(await readSmallJson(req));
        sendJson(res, { ok: true });
      } catch (error) {
        sendJson(res, { error: "draft_failed", message: error instanceof Error ? error.message : String(error) }, 400);
      }
    },
    async folder(res) {
      const folder = await openFeedbackFolder();
      if (folder === null) return sendJson(res, { error: "not_saved", message: "还没有存过反馈。点“遇到问题？有想法？”填一份，存好就有了" }, 404);
      sendJson(res, { path: folder });
    }
  };
}
import { createInstalledFirefoxAdapter } from "./firefox-platform.mjs";
import { createInstalledBraveAdapter } from "./brave-platform.mjs";
import { findPreviewBrowsers } from "./chunk-ZQINTBLD.js";
import { createChromiumModernPolicies } from "./chromium-modern-policies.mjs";
function startGuiServer(port = 3456, dependencies) {
  const supplied = dependencies && Object.hasOwn(dependencies,"browserPolicies");
  const candidate = supplied ? dependencies.browserPolicies
    : dependencies?.createRuntime || process.platform !== "win32" ? undefined
      : {firefox:createInstalledFirefoxAdapter(),brave:createInstalledBraveAdapter(),
          chrome:createChromiumModernPolicies("chrome"),edge:createChromiumModernPolicies("edge")};
  const browserPolicies = typeof candidate?.apply === "function" ? {firefox:candidate} : candidate;
  const orchestrator = createGuiOrchestrator(dependencies?.createRuntime ?? createPersistRuntime, dependencies?.ipIntelFetcher ?? fetchIpIntelligence, browserPolicies);
  const session = dependencies?.session ?? new GuiSession();
  const diagnostics = createDiagnostics(orchestrator);
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url || "/", `http://localhost:${port}`);
    const method = req.method?.toUpperCase() || "GET";
    const address = server.address();
    const actualPort = typeof address === "object" && address !== null ? address.port : port;
    const expectedOrigin = `http://127.0.0.1:${actualPort}`;
    if (method === "GET" && url.pathname === "/" && url.searchParams.has("token")) {
      if (session.bootstrap(req, res, url.searchParams.get("token"), expectedOrigin)) return;
      sendJson(res, { error: "invalid_or_used_bootstrap_token" }, 401);
      return;
    }
    const isApi = url.pathname.startsWith("/api/");
    if (!session.authorize(req, expectedOrigin, isApi)) {
      sendJson(res, { error: "unauthorized_local_session" }, 401);
      return;
    }
    if (method === "OPTIONS") {
      res.writeHead(204, {
        "Access-Control-Allow-Origin": expectedOrigin,
        "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type"
      });
      res.end();
      return;
    }
    try {
      if (method === "GET" && url.pathname === "/") {
        await serveHtml(res);
      } else if (method === "GET" && url.pathname === "/assets/gui/app.css") {
        await serveGuiAsset(res, "app.css");
      } else if (method === "GET" && url.pathname === "/assets/gui/app.js") {
        await serveGuiAsset(res, "app.js");
      } else if (method === "GET" && url.pathname === "/assets/gui/renderers.js") {
        await serveGuiAsset(res, "renderers.js");
      } else if (method === "GET" && url.pathname === "/assets/gui/state.js") {
        await serveGuiAsset(res, "state.js");
      } else if (method === "GET" && url.pathname === `/assets/fonts/${FONT_ASSET_NAME}`) {
        await serveFont(res);
      } else if (method === "GET" && url.pathname === "/api/events") {
        if (!orchestrator.attachSse(req, res)) {
          sendJson(res, { error: "too_many_sse_connections" }, 429);
          return;
        }
        res.writeHead(200, {
          "Content-Type": "text/event-stream",
          "Cache-Control": "no-cache",
          "Connection": "keep-alive"
        });
        res.write("\n");
        res.write(`data: ${JSON.stringify({ type: "catalog", signals: signalCatalog() })}

`);
        if (orchestrator.currentProgress?.()) res.write(`data: ${JSON.stringify(orchestrator.currentProgress())}

`);
      } else if (method === "GET" && url.pathname === "/api/status") {
        await handleStatus(orchestrator, res, url.searchParams.get("initial") === "1");
      } else if (method === "GET" && url.pathname === "/api/admin-status") {
        sendJson(res, { isAdmin: await checkIsAdmin() });
      } else if (method === "GET" && url.pathname === "/api/ip-now") {
        await handleIpNow(orchestrator, res);
      } else if (method === "POST" && url.pathname === "/api/node-check/open") {
        handleOpenNodeCheckSite(url.searchParams.get("site") || "", res);
      } else if (method === "GET" && url.pathname === "/api/reminder") {
        await handleReminder(orchestrator, res);
      } else if (method === "GET" && url.pathname === "/api/history") {
        await handleHistory(res);
      } else if (method === "POST" && url.pathname === "/api/diagnostics/prepare") {
        await diagnostics.prepare(req, res);
      } else if (method === "POST" && url.pathname === "/api/diagnostics/scan") {
        await diagnostics.scan(res);
      } else if (method === "GET" && url.pathname === "/api/diagnostics/draft") {
        sendJson(res, await readDraft());
      } else if (method === "POST" && url.pathname === "/api/diagnostics/draft") {
        await diagnostics.draft(req, res);
      } else if (method === "POST" && url.pathname === "/api/diagnostics/attach") {
        await diagnostics.attach(req, res, url);
      } else if (method === "POST" && url.pathname === "/api/diagnostics/save") {
        await diagnostics.save(res, url);
      } else if (method === "GET" && url.pathname === "/api/diagnostics/download") {
        await diagnostics.download(res, url);
      } else if (method === "POST" && url.pathname === "/api/diagnostics/folder") {
        await diagnostics.folder(res);
      } else if (method === "GET" && url.pathname === "/api/regions") {
        handleRegions(res);
      } else if ((method === "GET" || method === "POST") && url.pathname === "/api/templates") {
        await handleTemplates(res, method, url);
      } else if (method === "POST" && url.pathname === "/api/profiles") {
        if(refuseWhileFixing(orchestrator,res))return;
        try {
          const data=await readSmallJson(req);
          sendJson(res,await (await orchestrator.getRuntime()).profiles(data,()=>readTemplateBrowsers(orchestrator.browserPolicies)));
        }catch(err){sendJson(res,{message:err.message||"读取初始模板失败"},400)}
      } else if ((method === "GET" || method === "POST") && url.pathname === "/api/browsers") {
        await handleBrowserOptions(orchestrator, method, res, url);
      } else if (method === "GET" && url.pathname === "/api/fix/preview") {
        await handlePreview(orchestrator, res, url);
      } else if (method === "GET" && url.pathname === "/api/fix/precheck") {
        await handlePrecheck(orchestrator, res);
      } else if (method === "GET" && url.pathname === "/api/fix/off-preview") {
        await handleOffPreview(orchestrator, res);
      } else if (method === "POST" && url.pathname === "/api/fix/on") {
        await handleFixOn(orchestrator, res, url);
      } else if (method === "POST" && url.pathname === "/api/fix/off") {
        await handleFixOff(orchestrator, res, url);
      } else if (method === "POST" && url.pathname === "/api/fix/recover") {
        await handleRecover(orchestrator, res);
      } else if (method === "GET" && url.pathname === "/api/fonts/status") {
        await handleFontsStatus(orchestrator, res);
      } else if (method === "POST" && url.pathname === "/api/fonts/remove") {
        sendJson(res, {
          error: "font_removal_disabled",
          message: "中文字体移除功能已停用；已有备份仍可还原"
        }, 410);
      } else if (method === "POST" && url.pathname === "/api/fonts/restore") {
        await handleFontsRestore(orchestrator, res);
      } else if (method === "POST" && url.pathname === "/api/check/start") {
        await handleCheckStart(orchestrator, res, url);
      } else {
        res.writeHead(404);
        res.end("Not found");
      }
    } catch (err) {
      if (err instanceof RegionResolutionError) {
        sendJson(res, {
          error: {
            code: err.code,
            source: err.source,
            value: err.value,
            validRegions: err.validRegions
          }
        }, 400);
        return;
      }
      console.error("GUI 错误:", err);
      void logOperation("ERROR", `界面后台出错（${url.pathname}）：${err instanceof Error ? err.stack ?? err.message : String(err)}`);
      if (res.headersSent || res.writableEnded) return;
      sendJson(res, { error: String(err) }, 500);
    }
  });
  const guiServer = server;
  Object.defineProperties(guiServer, {
    ccFixSession: { value: session, enumerable: false },
    bootstrapUrl: { value: () => {
      const address = guiServer.address();
      if (typeof address !== "object" || address === null) throw new Error("GUI server is not listening");
      return `http://127.0.0.1:${address.port}/?token=${encodeURIComponent(session.bootstrapToken)}`;
    }, enumerable: false }
  });
  return new Promise((resolve2) => {
    server.listen(port, "127.0.0.1", () => {
      resolve2(guiServer);
      void (async () => {
        try {
          await (await orchestrator.getRuntime()).status();
        } catch {
        }
      })();
    });
  });
}

export {
  GuiSession,
  startGuiServer
};
//# sourceMappingURL=chunk-KWRE6FSB.js.map
