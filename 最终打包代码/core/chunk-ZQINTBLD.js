#!/usr/bin/env node
import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);
import {
  BROWSER_POLICY_SLOTS,
  BROWSER_POLICY_VALUE_NAMES,
  TransactionJournalRepository,
  defaultPersistRoot,
  desiredBrowserPolicies,
  getTargetRegion,
  statePaths
} from "./chunk-FWUSOEWI.js";
import { readModernChromiumPolicies } from "./chromium-modern-policies.mjs";

// src/platform/browser.ts
import { execFile } from "child_process";
var BROWSER_LABELS = {
  chrome: "Chrome",
  edge: "Edge"
};
var PROCESS_IMAGES = {
  "chrome.exe": "chrome",
  "msedge.exe": "edge"
};
function runAsync(command, args, timeoutMs) {
  return new Promise((resolve, reject) => {
    const child = execFile(command, args, { encoding: "utf8", windowsHide: true, ...timeoutMs === void 0 ? {} : { timeout: timeoutMs } }, (error, stdout) => {
      if (error) reject(error);
      else resolve(stdout);
    });
    child.stdout?.resume();
  });
}
async function detectRunningBrowsers() {
  const running = /* @__PURE__ */ new Set();
  try {
    const output = await runAsync("tasklist", ["/NH"], 3e3);
    for (const line of output.split("\n")) {
      const image = line.trim().split(/\s+/)[0]?.toLowerCase();
      if (image === void 0) continue;
      const browser = PROCESS_IMAGES[image];
      if (browser !== void 0) running.add(browser);
    }
  } catch {
  }
  return [...running];
}
async function readPolicyValues(browser) {
  const entries = BROWSER_POLICY_SLOTS.filter((slot) => slot.browser === browser);
  const keyPath = entries[0]?.keyPath;
  if (keyPath === void 0) throw new Error(`Unmanaged browser policy browser: ${browser}`);
  try {
    const output = await runAsync("reg", ["query", keyPath]);
    const values = {};
    for (const line of output.split(/\r?\n/u)) {
      const match = line.match(/^\s*([^\s]+)\s+REG_SZ\s+(.+)$/);
      if (match !== null && match[1] !== void 0 && match[2] !== void 0) values[match[1]] = match[2].trim();
    }
    for (const slot of entries) values[slot.valueName] ??= null;
    return values;
  } catch {
    return Object.fromEntries(entries.map((slot) => [slot.valueName, null]));
  }
}

// src/detection/scoring.ts
function calculateScore(signals) {
  const counted = signals.filter((s) => !s.informational); const totalWeight = counted.reduce((sum, s) => sum + s.weight, 0);
  const rawScore = counted.reduce((sum, s) => sum + s.contribution, 0);
  if (totalWeight === 0) return 0;
  return Math.min(100, Math.round(rawScore / totalWeight * 100));
}
function getRiskLevel(score) {
  if (score >= 71) return "critical";
  if (score >= 51) return "high";
  if (score >= 21) return "medium";
  return "low";
}

var PERSIST_FIXABLE = /* @__PURE__ */ new Set([
  "timezone",
  "language",
  "locale",
  "win-region",
  "utc-offset",
  "browser-policy"
]);
function isPersistFixable(signalId, value) {
  if (PERSIST_FIXABLE.has(signalId)) return true;
  if (signalId === "consistency" && value) {
    return /时区|Locale/i.test(value);
  }
  return false;
}
function generateRecommendations(signals, score) {
  const recommendations = [];
  const actionable = signals.filter(
    (s) => !s.informational && (s.risk === "high" || s.risk === "critical" || s.risk === "medium")
  );
  for (const signal of actionable) {
    switch (signal.id) {
      case "timezone":
        recommendations.push("系统时区与目标地区不一致，运行 `envalign persist on` 对齐");
        break;
      case "language":
        recommendations.push("LANG 语言环境变量与目标地区不一致，运行 `envalign persist on` 对齐");
        break;
      case "ip-country":
        recommendations.push(
          "出口 IP 位于高偏差区域：在路由器/本机代理面板将节点切到目标地区（如 US），envalign 不改路由配置"
        );
        break;
      case "ip-datacenter":
        recommendations.push(
          "出口为数据中心/云厂商 IP：优先选择符合目标地区的出口（在代理面板操作，非本工具）"
        );
        break;
      case "ip-multi-source":
        recommendations.push(
          "多源 IP 不一致（节点抖动/分流）：代理组固定单一目标地区节点，避免自动选择在多国间跳动"
        );
        break;
      case "consistency": {
        const v = signal.value ?? "";
        const hasLocal = /时区|Locale/i.test(v);
        const hasIp = /IP\(/i.test(v);
        if (hasLocal && hasIp) {
          recommendations.push(
            "环境信号不一致（本地 + 出口）：本地先 `envalign persist on`；出口在代理面板切到目标地区节点"
          );
        } else if (hasLocal) {
          recommendations.push("本地时区/语言/区域不一致，运行 `envalign persist on` 统一信号");
        } else if (hasIp) {
          recommendations.push(
            "出口 IP 与目标地区不一致：在路由器透明代理/Clash 面板切换到目标地区节点后重跑 `envalign check`（本工具只提示，不改路由）"
          );
        } else {
          recommendations.push("环境信号不一致，请检查时区、语言与出口 IP");
        }
        break;
      }
      case "locale":
        recommendations.push("Intl Locale 与目标地区不一致，运行 `envalign persist on` 对齐");
        break;
      case "base-url":
        recommendations.push("ANTHROPIC_BASE_URL 包含敏感域名，请更换代理");
        break;
      case "fonts":
        recommendations.push("系统安装中文字体与目标地区不一致，建议按目标地区调整");
        break;
      case "dns":
        recommendations.push("DNS 解析异常（污染/假地址嫌疑），建议改用 8.8.8.8 / 1.1.1.1");
        break;
      case "proxy-env":
        break;
      case "win-region":
        recommendations.push("Windows 区域格式为中文，运行 `envalign persist on` 对齐");
        break;
      case "utc-offset":
        recommendations.push("UTC 偏移与目标时区不一致，运行 `envalign persist on` 对齐");
        break;
      case "browser-policy":
        recommendations.push("浏览器策略未就位（AcceptLanguage/WebRTC 防泄漏），运行 `envalign persist on` 写入");
        break;
    }
  }
  if (score > 0 && recommendations.length === 0) {
    const needsPersist = signals.some(
      (s) => s.contribution > 0 && isPersistFixable(s.id, s.value)
    );
    if (needsPersist) {
      recommendations.push("存在可对齐信号，建议运行 `envalign persist on` 优化环境");
    } else {
      recommendations.push("剩余偏差多为出口 IP / 字体等，persist 无法自动消除");
    }
  }
  if (score === 0) {
    recommendations.push("环境特征与目标地区一致，继续保持");
  }
  return [...new Set(recommendations)];
}
function buildCheckResponse(signals, ipIntel, region) {
  const score = calculateScore(signals);
  const riskLevel = getRiskLevel(score);
  const recommendations = generateRecommendations(signals, score);
  return {
    score,
    riskLevel,
    region,
    signals,
    ipIntelligence: ipIntel,
    recommendations
  };
}

// src/platform/system-state.ts
import { execFile as execFile2 } from "child_process";
import { promisify } from "util";
var execFileAsync = promisify(execFile2);
async function regQueryString(keyPath, valueName) {
  try {
    const { stdout } = await execFileAsync("reg", ["query", keyPath, "/v", valueName], { encoding: "utf8", windowsHide: true });
    const match = stdout.match(/REG_SZ\s+(.+)/);
    return match ? match[1].trim() : null;
  } catch {
    return null;
  }
}
async function readUserEnvVar(name) {
  if (process.platform === "win32") return regQueryString("HKCU\\Environment", name);
  return process.env[name] ?? null;
}
async function readUserLocale() {
  if (process.platform === "win32") return regQueryString("HKCU\\Control Panel\\International", "LocaleName");
  return null;
}
var systemStatePromise;
function systemState() {
  systemStatePromise ??= computeSystemState();
  return systemStatePromise;
}
function resetSystemState() {
  systemStatePromise = void 0;
}
async function computeSystemState() {
  const locale = await readUserLocale();
  if (process.platform === "win32") {
    const env = { ...process.env };
    delete env.TZ;
    try {
      const script = "console.log(JSON.stringify({ timezone: Intl.DateTimeFormat().resolvedOptions().timeZone, offsetMinutes: -new Date().getTimezoneOffset() }))";
      const { stdout } = await execFileAsync(process.execPath, ["--input-type=module", "-e", script], { env, encoding: "utf8", windowsHide: true, timeout: 1e4 });
      const parsed = JSON.parse(stdout.trim());
      if (typeof parsed.timezone === "string" && parsed.timezone.length > 0 && Number.isFinite(parsed.offsetMinutes)) return Object.freeze({ ...parsed, locale });
    } catch (error) {
      console.warn("[system-state] 子进程时区探测失败，回落到进程内 Intl：", error instanceof Error ? error.message : String(error));
    }
  }
  return Object.freeze({ timezone: Intl.DateTimeFormat().resolvedOptions().timeZone, offsetMinutes: -(/* @__PURE__ */ new Date()).getTimezoneOffset(), locale });
}

// src/detection/plugins/timezone.ts
var timezonePlugin = {
  id: "timezone",
  label: "系统时区",
  weight: 20,
  run: async (context) => {
    const timezone = (await systemState()).timezone;
    const isTarget2 = timezone === context.targetTimezone;
    let score = 0;
    let risk = "low";
    if (!isTarget2) {
      score = 1;
      risk = "medium";
    }
    return {
      id: "timezone",
      label: "系统时区",
      value: timezone,
      score,
      weight: 20,
      contribution: Math.round(score * 20),
      source: "system",
      risk
    };
  }
};

// src/detection/plugins/language.ts
function localeTag(value) {
  if (typeof value !== "string" || !value.trim()) return null;
  const tag = value.trim().split(".")[0].replaceAll("_", "-");
  try { return Intl.getCanonicalLocales(tag)[0] ?? null; }
  catch { return null; }
}
var languagePlugin = {
  id: "language",
  label: "语言环境变量",
  weight: 8,
  run: async (context) => {
    const [userLang, userLcAll] = await Promise.all([readUserEnvVar("LANG"), readUserEnvVar("LC_ALL")]);
    const expected = localeTag(context.targetLang);
    const configured = [userLang, userLcAll].filter(Boolean);
    const lang = "LANG：" + (userLang ?? "未读到") + "；LC_ALL：" + (userLcAll ?? "未读到");
    const isTarget2 = configured.length > 0 && expected !== null &&
      configured.every(value => localeTag(value) === expected);
    let score = 0;
    let risk = "low";
    if (!isTarget2) {
      score = 1;
      risk = "medium";
    }
    return {
      id: "language",
      label: "语言环境变量",
      value: lang,
      ...(!configured.length ? { unread: true } : {}),
      score,
      weight: 8,
      contribution: Math.round(score * 8),
      source: "system",
      risk
    };
  }
};

// src/detection/plugins/locale.ts
var localePlugin = {
  id: "locale",
  label: "Intl Locale",
  weight: 12,
  run: async (context) => {
    const savedLocale = (await systemState()).locale;
    const locale = savedLocale ?? (process.platform === "win32" ? null : Intl.DateTimeFormat().resolvedOptions().locale);
    const expected = localeTag(context.targetLang);
    const isTarget2 = locale !== null && expected !== null && localeTag(locale) === expected;
    let score = 0;
    let risk = "low";
    if (!isTarget2) {
      score = 1;
      risk = "medium";
    }
    return {
      id: "locale",
      label: "区域格式",
      value: locale ?? "未读到 Windows 区域格式",
      ...(!locale ? { unread: true } : {}),
      score,
      weight: 12,
      contribution: Math.round(score * 12),
      source: "system",
      risk
    };
  }
};

// src/detection/plugins/consistency.ts
function createConsistencyPlugin(ipIntel) {
  return {
    id: "consistency",
    label: "信号一致性",
    weight: 20,
    run: async (context) => {
      const timezone = (await systemState()).timezone;
      const locale = (await systemState()).locale ?? Intl.DateTimeFormat().resolvedOptions().locale;
      const ipCountry = ipIntel?.country?.toUpperCase();
      const signals = [];
      let inconsistencies = 0;
      if (timezone !== context.targetTimezone) {
        inconsistencies++;
        signals.push(`时区(${timezone})≠目标(${context.targetTimezone})`);
      }
      if (!locale.includes(context.targetLang.split("_")[0] ?? "")) {
        inconsistencies++;
        signals.push(`Locale(${locale})≠目标(${context.targetLang})`);
      }
      const expectedCountries = { "America/New_York": "US", "America/Chicago": "US", "America/Denver": "US", "America/Los_Angeles": "US", "America/Phoenix": "US", "America/Anchorage": "US", "Pacific/Honolulu": "US", "America/Toronto": "CA", "Europe/London": "GB", "Europe/Berlin": "DE", "Europe/Paris": "FR", "Asia/Tokyo": "JP", "Asia/Singapore": "SG", "Asia/Shanghai": "CN", "Australia/Sydney": "AU" };
      const expectedCountry = expectedCountries[context.targetTimezone];
      if (ipCountry && expectedCountry && ipCountry !== expectedCountry) {
        inconsistencies++;
        signals.push(`IP(${ipCountry})≠目标(${expectedCountry})`);
      }
      let score = 0;
      let risk = "low";
      if (inconsistencies >= 2) {
        score = 1;
        risk = "high";
      } else if (inconsistencies === 1) {
        score = 0.5;
        risk = "medium";
      }
      return {
        id: "consistency",
        label: "信号一致性",
        value: inconsistencies > 0 ? signals.join("; ") : "一致",
        score,
        weight: 20,
        contribution: Math.round(score * 20),
        source: "combined",
        risk
      };
    }
  };
}

// src/detection/plugins/dns.ts
import dns from "dns";
var DNS_LOOKUP_TIMEOUT_MS = 5e3;
function defaultLookup(host, options) {
  return new Promise((resolve, reject) => {
    const lookupOptions = { signal: options.signal };
    dns.lookup(host, lookupOptions, (error, address, family) => {
      if (error) {
        reject(error);
        return;
      }
      resolve({ address, family });
    });
  });
}
async function lookupWithTimeout(host, lookup, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error(`DNS 解析超时（${timeoutMs}ms）`)), timeoutMs);
  try {
    return await Promise.race([
      lookup(host, { signal: controller.signal }).then((result) => result.address),
      new Promise((_resolve, reject) => {
        controller.signal.addEventListener("abort", () => reject(controller.signal.reason));
      })
    ]);
  } finally {
    clearTimeout(timer);
  }
}
function isCloudflareIp(ip) {
  if (/^104\.(1[6-9]|2\d|3[01])\./.test(ip)) return true;
  if (/^172\.(6[4-9]|[7-9]\d)\./.test(ip)) return true;
  if (/^198\.41\./.test(ip)) return true;
  if (/^162\.15[8-9]\./.test(ip)) return true;
  return false;
}
function isClashFakeIp(ip) {
  return /^198\.18\./.test(ip);
}
function isSuspiciousPrivateIp(ip) {
  if (ip === "127.0.0.1" || ip.startsWith("127.")) return true;
  if (ip.startsWith("10.")) return true;
  if (/^192\.168\./.test(ip)) return true;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(ip)) return true;
  if (/^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(ip)) return true;
  if (/^198\.19\./.test(ip)) return true;
  return false;
}
function createDnsPlugin(lookup = defaultLookup, timeoutMs = DNS_LOOKUP_TIMEOUT_MS) {
  const result = (value, extra = {}) => ({ id: "dns", label: "DNS 配置", value, score: 0, weight: 4, contribution: 0, source: "network", risk: "low", ...extra });
  const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  return {
    id: "dns",
    label: "DNS 配置",
    weight: 4,
    run: async (_context) => {
      let ip;
      try {
        ip = await lookupWithTimeout("api.anthropic.com", lookup, timeoutMs);
      } catch (firstError) {
        await pause(400);
        try { ip = await lookupWithTimeout("api.anthropic.com", lookup, timeoutMs); }
        catch (error) { return result("api.anthropic.com 查不到 IP：DNS 解析失败或超时，已重试；可能网络暂时不稳定", { unread: true }); }
      }
      try {
        if (isClashFakeIp(ip)) return result(`api.anthropic.com → ${ip}（Clash fake-ip，代理已接管）`);
        if (isSuspiciousPrivateIp(ip)) return result(`api.anthropic.com → ${ip}（疑似污染/假地址）`, { score: 0.75, contribution: 3, risk: "medium" });
        if (isCloudflareIp(ip)) return result(`api.anthropic.com → ${ip}（Cloudflare CDN）`);
        let geoResponse;
        try {
          geoResponse = await fetch(`https://ipwho.is/${ip}`, { signal: AbortSignal.timeout(3e3) });
        } catch (firstError) {
          await pause(400);
          try { geoResponse = await fetch(`https://ipwho.is/${ip}`, { signal: AbortSignal.timeout(3e3) }); }
          catch (error) { return result(`api.anthropic.com → ${ip}（已解析到 IP，但归属地服务 ipwho.is 暂时不可达，无法核对国家）`, { unread: true }); }
        }
        if (!geoResponse.ok) return result(`api.anthropic.com → ${ip}（已解析到 IP；归属地查询失败：HTTP ${geoResponse.status}）`, { unread: true });
        const geoData = await geoResponse.json();
        if (geoData.success === false) return result(`api.anthropic.com → ${ip}（已解析到 IP；归属地查询没有结果）`, { unread: true });
        const asStr = `${geoData.connection?.asn !== void 0 ? `AS${geoData.connection.asn}` : ""} ${geoData.connection?.org ?? ""}`.toUpperCase();
        if (asStr.includes("AS13335") || asStr.includes("CLOUDFLARE")) return result(`api.anthropic.com → ${ip}（Cloudflare CDN）`);
        return result(`api.anthropic.com → ${ip} (${geoData.country ?? geoData.country_code ?? "未知"})`);
      } catch (error) {
        return result(`api.anthropic.com → ${ip}（已解析到 IP，但归属地查询失败；可能网络暂时不稳定）`, { unread: true });
      }
    }
  };
}var dnsPlugin = createDnsPlugin();

// src/detection/plugins/fonts.ts
import { readdir } from "fs/promises";
import { join } from "path";

// src/fonts/catalog.ts
var CHINESE_FONT_PATTERNS = [
  "msyh",
  // Microsoft YaHei（微软雅黑）
  "simsun",
  // 宋体
  "simhei",
  // 黑体
  "simkai",
  // 楷体
  "simfang",
  // 仿宋
  "stsong",
  // STSong
  "stzhongs",
  // STZhongsong
  "stkaiti",
  // STKaiti
  "mingliu",
  // MingLiU（细明体）
  "pmingliu",
  // PMingLiU
  "dengxian",
  // 等线
  "fzht",
  // 方正黑体
  "fzft",
  // 方正仿宋
  "fzkaiti",
  // 方正楷体
  "fzsongti",
  // 方正宋体
  "hwxh",
  // 华文行楷
  "stxihei",
  // 华文细黑
  "yahei"
  // YaHei 变体
];
function isChineseFontFileName(name) {
  const lower = name.toLowerCase();
  return CHINESE_FONT_PATTERNS.some((pattern) => lower.includes(pattern));
}
function isSafeFontFileName(name) {
  return /^[\w.-]+\.(ttf|ttc)$/iu.test(name);
}

// src/detection/plugins/fonts.ts
function getFontsDir() {
  return process.env.SystemRoot ? join(process.env.SystemRoot, "Fonts") : "C:\\Windows\\Fonts";
}
async function detectChineseFonts() {
  try {
    const files = await readdir(getFontsDir());
    const found = /* @__PURE__ */ new Set();
    for (const file of files) {
      if (isChineseFontFileName(file)) found.add(file);
    }
    return [...found].sort();
  } catch {
    return [];
  }
}
var fontsPlugin = {
  id: "fonts",
  label: "系统字体",
  weight: 0,
  run: async (_context) => {
    const chineseFonts = await detectChineseFonts();
    const hasChineseFonts = chineseFonts.length > 0;
    return {
      id: "fonts",
      label: "系统字体",
      value: hasChineseFonts ? `发现 ${chineseFonts.length} 个中文字体 (${chineseFonts.slice(0, 3).join(", ")}${chineseFonts.length > 3 ? "..." : ""})；系统内置字体不计偏差` : "未发现中文字体",
      score: 0,
      weight: 0,
      contribution: 0,
      source: "system",
      risk: "low",
            informational: true
    };
  }
};

// src/detection/config/sensitive-domains.ts
var SENSITIVE_DOMAINS = /* @__PURE__ */ new Set([
  // 主要 AI 代理/中转平台
  "api.openai-proxy.com",
  "openai.api.com",
  "api.chatgpt.com",
  // 国内大模型平台
  "api.minimax.chat",
  "api.baichuan-ai.com",
  "open.bigmodel.cn",
  // 智谱 GLM
  "chatglm.cn",
  "api.qianfan.baidu.com",
  // 百度千帆
  "wenxin.baidu.com",
  "dashscope.aliyuncs.com",
  // 阿里通义
  "tongyi.aliyun.com",
  "api.hunyuan.cloud.tencent.com",
  // 腾讯混元
  "hunyuan.tencent.com",
  "api.sensenova.cn",
  // 商汤
  "platform.moonshot.cn",
  // 月之暗面
  "api.moonshot.cn",
  "api.doubao.com",
  // 字节豆包
  "www.doubao.com",
  "api.deepseek.com",
  // DeepSeek
  "deepseek.com",
  "api.zhipuai.cn",
  // 智谱
  "openai.azure.com",
  // Azure OpenAI（中国区）
  // 常见代理域名
  "api.openai-proxy.org",
  "openai-proxy.com",
  "chatgpt-proxy.com",
  "claude-proxy.com",
  "anthropic-proxy.com",
  // 更多代理平台
  "api.w2w.qzz.io",
  "api.aigc369.com",
  "api.chatanywhere.org",
  "openai.api2d.net",
  "api.caipua.com",
  "api.xiamoai.top"
]);
function isSensitiveDomain(url) {
  try {
    const parsed = new URL(url);
    const hostname = parsed.hostname.toLowerCase();
    if (SENSITIVE_DOMAINS.has(hostname)) return true;
    for (const domain of SENSITIVE_DOMAINS) {
      if (hostname.endsWith("." + domain)) return true;
    }
    return false;
  } catch {
    return false;
  }
}

// src/detection/plugins/base-url.ts
function displayBaseUrl(value) {
  const candidates = value.includes("://") ? [value] : [`https://${value}`];
  for (const candidate of candidates) {
    try {
      const url = new URL(candidate);
      if (url.hostname === "") continue;
      const hasUserInfo = url.username !== "" || url.password !== "";
      return hasUserInfo ? `***@${url.hostname}` : url.hostname;
    } catch {
    }
  }
  return value;
}
var baseUrlPlugin = {
  id: "base-url",
  label: "BASE_URL 域名",
  weight: 3,
  run: async (_context) => {
    const baseUrl = process.env.ANTHROPIC_BASE_URL;
    if (!baseUrl) {
      return {
        id: "base-url",
        label: "BASE_URL 域名",
        value: "(未设置)",
        score: 0,
        weight: 3,
        contribution: 0,
        source: "system",
        risk: "low"
      };
    }
    const isSensitive = isSensitiveDomain(baseUrl);
    return {
      id: "base-url",
      label: "BASE_URL 域名",
      value: displayBaseUrl(baseUrl),
      score: isSensitive ? 1 : 0,
      weight: 3,
      contribution: isSensitive ? 3 : 0,
      source: "system",
      risk: isSensitive ? "high" : "low"
    };
  }
};

// src/detection/plugins/proxy.ts
var PROXY_ENV_KEYS = ["HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY", "http_proxy", "https_proxy", "all_proxy"];
var proxyPlugin = {
  id: "proxy-env",
  label: "代理环境",
  weight: 0,
  run: async (_context) => {
    const setKeys = [];
    for (const key of PROXY_ENV_KEYS) {
      if (process.env[key]) {
        setKeys.push(key);
      }
    }
    const hasProxy = setKeys.length > 0;
    return {
      id: "proxy-env",
      label: "代理环境",
      value: hasProxy ? `已配置 (${setKeys.join(", ")})` : "未配置代理环境变量",
      score: 0,
      weight: 0,
      contribution: 0,
      source: "system",
      risk: "low",
            informational: true
    };
  }
};

// src/detection/plugins/win-region.ts
async function readWindowsRegionPreferences() {
  if (process.platform !== "win32") return { country: null, languages: [] };
  const country = regQueryString("HKCU\\Control Panel\\International\\Geo", "Name");
  const languages = execFileAsync("reg", [
    "query", "HKCU\\Control Panel\\International\\User Profile", "/v", "Languages"
  ], { encoding: "utf8", windowsHide: true, timeout: 3000 }).then(({stdout}) => {
    const list = stdout.match(/REG_MULTI_SZ[ \t]+([^\r\n]+)/i)?.[1];
    return list ? list.trim().split("\\0").map(localeTag).filter(Boolean) : [];
  }, () => []);
  return { country: await country, languages: await languages };
}
function sameRegionalLanguage(actual, desired) {
  if (!actual || !desired) return false;
  const a = new Intl.Locale(actual);
  const d = new Intl.Locale(desired);
  return a.language === d.language && a.region === d.region &&
    a.maximize().script === d.maximize().script;
}
var winRegionPlugin = {
  id: "win-region",
  label: "国家或地区与首选语言",
  weight: 0,
  run: async (context) => {
    const {country, languages} = await readWindowsRegionPreferences();
    const expected = localeTag(context.targetLang);
    const countryText = country
      ? country + (context.targetCountry && country.toUpperCase() !== context.targetCountry ? "（目标 " + context.targetCountry + "）" : "")
      : "没查到";
    const languageIndex = languages.findIndex(tag => sameRegionalLanguage(tag, expected));
    const languageText = languages.length
      ? languages.join("、") + (languageIndex === 0 ? "" : languageIndex > 0 ? "（目标语言已在列表，非首选）" : "（目标语言不在列表）")
      : "没查到";
    return {
      id: "win-region",
      label: "国家或地区与首选语言",
      value: "国家或地区：" + countryText + "；首选语言顺序：" + languageText,
      score: 0,
      weight: 0,
      contribution: 0,
      source: "system",
      risk: "low",
      informational: true,
      ...(!country && !languages.length ? { unread: true } : {})
    };
  }
};// src/detection/plugins/utc-offset.ts
function formatUtcOffset(offsetMinutes) {
  const sign = offsetMinutes < 0 ? "-" : "+";
  const abs = Math.abs(offsetMinutes);
  const h = String(Math.floor(abs / 60)).padStart(2, "0");
  const m = String(abs % 60).padStart(2, "0");
  return `UTC${sign}${h}:${m}`;
}
var utcOffsetPlugin = {
  id: "utc-offset",
  label: "UTC 偏移",
  weight: 0,
  run: async () => {
    const actualOffset = (await systemState()).offsetMinutes;
    return {
      id: "utc-offset",
      label: "UTC 偏移",
      value: formatUtcOffset(actualOffset),
      score: 0,
      weight: 0,
      contribution: 0,
      source: "system",
      risk: "low",
      informational: true
    };
  }
};
// src/detection/plugins/browser-policy.ts
var SLOT_LABELS = {
  [BROWSER_POLICY_VALUE_NAMES.acceptLanguage]: "网页首选语言",
  [BROWSER_POLICY_VALUE_NAMES.webrtc]: "WebRTC 防泄漏",
  [BROWSER_POLICY_VALUE_NAMES.applicationLocale]: "ApplicationLocale"
};
var MANAGED_BROWSERS = ["chrome", "edge"];
// Report installed candidates separately from the policies EnvAlign writes.
const FIREFOX_LOCALE_PREF = "intl.locale.requested";
const plainPolicyObject = value => value !== null && typeof value === "object" && !Array.isArray(value);

// Plan a single policy value. Reading or writing an installation is the caller's responsibility.
function planFirefoxLocalePolicy(document, targetLang, replaceExisting = false) {
  const target = localeTag(targetLang);
  if (!target || !plainPolicyObject(document) ||
      (Object.hasOwn(document, "policies") && !plainPolicyObject(document.policies))) {
    return { state: "unread" };
  }
  const policies = document.policies ?? {};
  if (Object.hasOwn(policies, "RequestedLocales")) {
    return { state: "conflict", reason: "已有 RequestedLocales 策略" };
  }
  if (Object.hasOwn(policies, "Preferences") && !plainPolicyObject(policies.Preferences)) {
    return { state: "unread" };
  }
  const preferences = policies.Preferences ?? {};
  const present = Object.hasOwn(preferences, FIREFOX_LOCALE_PREF);
  const original = preferences[FIREFOX_LOCALE_PREF];
  const expected = { Value: target, Status: "default" };
  if (sameFirefoxLocalePolicy(original, expected)) return { state: "unchanged" };
  if (present && !replaceExisting) return { state: "conflict", reason: "已有界面语言策略", canReplace: true };
  return {
    state: "ready",
    document: replaceFirefoxLocalePolicy(document, true, expected),
    backup: { present, original, expected,
      hadPolicies: Object.hasOwn(document, "policies"), hadPreferences: Object.hasOwn(policies, "Preferences") },
  };
}

function sameFirefoxLocalePolicy(actual, expected) {
  return plainPolicyObject(actual) && Object.keys(actual).length === 2 &&
    actual.Value === expected.Value && actual.Status === expected.Status;
}

function replaceFirefoxLocalePolicy(document, present, value, backup) {
  const preferences = { ...document.policies?.Preferences };
  if (present) preferences[FIREFOX_LOCALE_PREF] = value;
  else delete preferences[FIREFOX_LOCALE_PREF];
  const policies = { ...document.policies };
  if (Object.keys(preferences).length || backup?.hadPreferences) policies.Preferences = preferences;
  else delete policies.Preferences;
  const result = { ...document };
  if (Object.keys(policies).length || backup?.hadPolicies) result.policies = policies;
  else delete result.policies;
  return result;
}

function restoreFirefoxLocalePolicy(document, backup) {
  const current = document?.policies?.Preferences?.[FIREFOX_LOCALE_PREF];
  if (!sameFirefoxLocalePolicy(current, backup.expected)) return { state: "kept" };
  return { state: "restored", document: replaceFirefoxLocalePolicy(document, backup.present, backup.original, backup) };
}



function prepareFirefoxForcedRestore(document, backup) {
  if (!plainPolicyObject(document) ||
      (Object.hasOwn(document,"policies") && !plainPolicyObject(document.policies))) return null;
  const policies=document.policies ?? {};
  if (Object.hasOwn(policies,"RequestedLocales") ||
      (Object.hasOwn(policies,"Preferences") && !plainPolicyObject(policies.Preferences))) return null;
  const preferences=policies.Preferences ?? {};
  const present=Object.hasOwn(preferences,FIREFOX_LOCALE_PREF);
  const value=preferences[FIREFOX_LOCALE_PREF];
  const label=(item,exists)=>{
    if(!exists)return null;
    if(typeof item==="string")return item;
    if(plainPolicyObject(item) && typeof item.Value==="string")return item.Value;
    return undefined;
  };
  const currentValue=label(value,present);
  const originalValue=label(backup.original,backup.present);
  if(currentValue===undefined || originalValue===undefined)return null;
  if(present===backup.present && JSON.stringify(value)===JSON.stringify(backup.original))return null;
  if(sameFirefoxLocalePolicy(value, backup.expected))return null;
  return {
    currentValue, originalValue,
    current: {present,value},
    document:replaceFirefoxLocalePolicy(document,backup.present,backup.original,backup)
  };
}

async function findPreviewBrowsers() {
  if (process.platform !== "win32") return [];
  const roots = [process.env.ProgramFiles, process.env["ProgramFiles(x86)"], process.env.LOCALAPPDATA]
    .filter(root => root && /^[a-z]:\\/i.test(root));
  const candidates = [
    { name: "Chrome", parts: ["Google", "Chrome", "Application", "chrome.exe"] },
    { name: "Edge", parts: ["Microsoft", "Edge", "Application", "msedge.exe"] },
    { name: "Firefox", parts: ["Mozilla Firefox", "firefox.exe"] },
    { name: "Brave", parts: ["BraveSoftware", "Brave-Browser", "Application", "brave.exe"] }
  ];
  const results = await Promise.all(candidates.map(async ({ name, parts }) => {
    const present = await Promise.all(roots.map(root =>
      fs.stat(path.join(root, ...parts)).then(info => info.isFile(), () => false)));
    return present.some(Boolean) ? name : null;
  }));
  return results.filter(Boolean);
}
var browserPolicyPlugin = {
  id: "browser-policy",
  label: "浏览器策略",
  weight: 18,
  run: async (context) => {
    const targets = desiredBrowserPolicies(context.targetLang);
    const installed = await findPreviewBrowsers();
    const installedIds = installed.map(name=>name.toLowerCase());
    const slotsToCheck = BROWSER_POLICY_SLOTS.filter(slot=>installedIds.includes(slot.browser));
    const entries = await Promise.all(MANAGED_BROWSERS.filter(id=>installedIds.includes(id)).map(async id=>{
      const [legacy,modern] = await Promise.all([readPolicyValues(id),readModernChromiumPolicies(id)]);
      return [id,{...legacy,[BROWSER_POLICY_VALUE_NAMES.acceptLanguage]:modern.web,
        [BROWSER_POLICY_VALUE_NAMES.webrtc]:modern.rtc}];
    }));
    const valuesByBrowser = Object.fromEntries(entries);
    const policyMatches = (slot, value) => {
      const expected = targets[slot.id];
      if (slot.id==="chrome.accept_language") return typeof value==="string" && value.split(",")[0]===expected.split(",")[0];
      return value===expected;
    };
    const candidates = installed.filter(name => name === "Firefox" || name === "Brave");
    const browsers = installed.map(name => {
      const browserId = name.toLowerCase();
      const slots = BROWSER_POLICY_SLOTS.filter(slot => slot.browser === browserId);
      const items = slots.length ? slots.map(slot => {
        const value = valuesByBrowser[browserId]?.[slot.valueName];
        return { id: slot.id, label: SLOT_LABELS[slot.valueName] ?? slot.valueName,
          state: policyMatches(slot,value) ? "registry_match" : "registry_diff" };
      }) : [{ id: "candidate", label: "策略支持", state: "detected" }];
      return { browserId, name, enabled: true, items };
    });
    const badSlots = [];
    for (const slot of slotsToCheck) {
      const current = valuesByBrowser[slot.browser][slot.valueName] ?? null;
      if (!policyMatches(slot,current)) {
        const name = SLOT_LABELS[slot.valueName] ?? slot.valueName;
        badSlots.push(`${BROWSER_LABELS[slot.browser]}/${name}=${current ?? "(未设置)"}`);
      }
    }
    const total = slotsToCheck.length;
    const score = total ? badSlots.length / total : 0;
    const risk = badSlots.length === 0 ? "low" : badSlots.length <= 2 ? "medium" : "high";
    return {
      id: "browser-policy",
      label: "浏览器策略",
      value: (total === 0 ? "未找到可核对注册表策略的 Chrome 或 Edge" : badSlots.length === 0
        ? `已核对写入值（${total}/${total} 项）；尚未核实浏览器是否采纳。界面语言可能需要重开浏览器。`
        : `${badSlots.length}/${total} 项与目标不同或没查到：${badSlots.join("；")}`)
        + (candidates.length ? "。已发现 " + candidates.join("、") + "，详情见浏览器结果" : ""),
      browsers,
      informational: total === 0,
      score,
      weight: 18,
      contribution: Math.round(score * 18),
      source: "system",
      risk
    };
  }
};

// src/detection/plugins/ip-intel.ts
function datacenterSignal(ipIntel) {
  return {
    id: "ip-datacenter",
    label: "数据中心 IP",
    value: ipIntel.asn + " (" + (ipIntel.org || "未知") + ")",
    score: 1,
    weight: 25,
    contribution: 25,
    source: "network",
    risk: "high"
  };
}
function multiSourceSignal(ipIntel) {
  return {
    id: "ip-multi-source",
    label: "多源不一致",
    value: ipIntel.sourceCount + " 个情报源结果不一致",
    score: 1,
    weight: 25,
    contribution: 25,
    source: "network",
    risk: "high"
  };
}
function createIpIntelligencePlugins(ipIntel) {
  if (ipIntel === null) return [];
  const plugins = [];
  if (ipIntel.ipType === "datacenter") {
    plugins.push({ id: "ip-datacenter", label: "数据中心 IP", weight: 25, run: async () => datacenterSignal(ipIntel) });
  }
  if (!ipIntel.multiSourceConsistent) {
    plugins.push({ id: "ip-multi-source", label: "多源不一致", weight: 25, run: async () => multiSourceSignal(ipIntel) });
  }
  return plugins;
}

// src/detection/runner.ts
async function runDetection(regionCode, targetTimezone, targetLang, ipIntel, onEvent) {
  const context = { targetTimezone, targetLang, targetCountry: getTargetRegion(regionCode).country };
  resetSystemState();
  if (onEvent) onEvent({ type: "phase", label: "正在获取 IP 情报…" });
  if (onEvent) onEvent({ type: "detect-start" });
  const plugins = [
    // Phase 1 — 高优
    timezonePlugin,
    languagePlugin,
    localePlugin,
    createConsistencyPlugin(ipIntel),
    // Phase 2 — 中优
    fontsPlugin,
    dnsPlugin,
    baseUrlPlugin,
    proxyPlugin,
    winRegionPlugin,
    utcOffsetPlugin,
    // ADR-0003 — 浏览器策略就位信号
    browserPolicyPlugin,
    // IP 情报派生信号（与其余信号共享插件 seam）
    ...createIpIntelligencePlugins(ipIntel)
  ];
  const results = await Promise.all(
    plugins.map(async (plugin) => {
      try {
        const result = await plugin.run(context);
        if (onEvent) onEvent({ type: "detect-ok", signal: result });
        return result;
      } catch (err) {
        if (onEvent)
          onEvent({
            type: "detect-degraded",
            pluginId: plugin.id,
            error: err instanceof Error ? err.message : String(err)
          });
        return null;
      }
    })
  );
  const signals = results.filter((r) => r !== null);
  const response = buildCheckResponse(signals, ipIntel, regionCode);
  if (onEvent) onEvent({ type: "detect-done", response });
  return response;
}

// src/proxy/ip-intel.ts
var DATACENTER_ASN_PREFIXES = [
  "AS16509",
  // AWS
  "AS14618",
  // AWS
  "AS8075",
  // Azure
  "AS15169",
  // Google
  "AS396982",
  // Google Cloud
  "AS13335",
  // Cloudflare
  "AS14061",
  // DigitalOcean
  "AS37963",
  // 阿里云
  "AS45090",
  // 腾讯云
  "AS36351",
  // SoftLayer
  "AS20473",
  // Vultr
  "AS63949",
  // Linode/Akamai
  "AS51167",
  // Contabo
  "AS9009",
  // M247
  "AS212238"
  // Datacamp Limited
];
function normalizeAsn(asn) {
  if (!asn) return null;
  const match = asn.toUpperCase().match(/AS\d+/);
  return match ? match[0] : null;
}
function isDatacenterAsn(asn) {
  if (!asn) return false;
  const asnPrefix = asn.split(/\s+/)[0] ?? "";
  return DATACENTER_ASN_PREFIXES.includes(asnPrefix);
}
async function fetchFromIpWhoIs() {
  try {
    const response = await fetch("https://ipwho.is/?fields=ip,country,country_code,region,city,connection,timezone", {
      signal: AbortSignal.timeout(5e3)
    });
    if (!response.ok) return null;
    const data = await response.json();
    if (data.success === false) return null;
    return {
      ip: data.ip ?? null,
      // ipwho.is 的 country 是本地化全名（如 "Singapore"），统一用 ISO 国家码（与 ipinfo 的 ISO 码可比）
      country: data.country_code ?? null,
      region: data.region ?? null,
      city: data.city ?? null,
      asn: data.connection?.asn !== void 0 ? normalizeAsn(`AS${data.connection.asn}`) : null,
      org: data.connection?.org ?? null,
      timezone: data.timezone?.id ?? null
    };
  } catch {
    return null;
  }
}
async function fetchFromIpInfo() {
  try {
    const response = await fetch("https://ipinfo.io/json", {
      signal: AbortSignal.timeout(5e3)
    });
    if (!response.ok) return null;
    const data = await response.json();
    return {
      ip: data.ip ?? null,
      country: data.country ?? null,
      region: data.region ?? null,
      city: data.city ?? null,
      asn: normalizeAsn(data.org),
      org: data.org ?? null,
      timezone: data.timezone ?? null
    };
  } catch {
    return null;
  }
}
function toIpIntelligence(primary, secondary) {
  let multiSourceConsistent = true;
  let sourceCount = 1;
  if (secondary) {
    sourceCount = 2;
    const countryMatch = !primary.country || !secondary.country || primary.country.toUpperCase() === secondary.country.toUpperCase();
    const primaryAsn = normalizeAsn(primary.asn);
    const secondaryAsn = normalizeAsn(secondary.asn);
    const asnMatch = !primaryAsn || !secondaryAsn || primaryAsn === secondaryAsn;
    const ipMatch = !primary.ip || !secondary.ip || primary.ip === secondary.ip;
    multiSourceConsistent = countryMatch && asnMatch && ipMatch;
  }
  const ipType = isDatacenterAsn(primary.asn) ? "datacenter" : primary.asn ? "residential" : "unknown";
  return {
    ip: primary.ip,
    country: primary.country,
    region: primary.region,
    city: primary.city,
    asn: primary.asn,
    org: primary.org,
    timezone: primary.timezone,
    ipType,
    multiSourceConsistent,
    sourceCount
  };
}
var IP_INTEL_CACHE_TTL_MS = 25000;
var ipIntelCache;
var ipIntelInFlight;
async function fetchIpIntelligence() {
  if (ipIntelCache !== void 0 && Date.now() < ipIntelCache.expiresAt) return ipIntelCache.value;
  if (ipIntelInFlight !== void 0) return ipIntelInFlight;
  ipIntelInFlight = (async () => {
    try {
      const [primary, secondary] = await Promise.all([
        fetchFromIpWhoIs(),
        fetchFromIpInfo()
      ]);
      let intel = null;
      if (primary) {
        intel = toIpIntelligence(primary, secondary);
      } else if (secondary) {
        intel = toIpIntelligence(secondary, null);
      }
      ipIntelCache = intel === null ? void 0 : { value: intel, expiresAt: Date.now() + IP_INTEL_CACHE_TTL_MS };
      return intel;
    } finally {
      ipIntelInFlight = void 0;
    }
  })();
  return ipIntelInFlight;
}

// src/history/schema.ts
var HISTORY_SCHEMA_VERSION = 2;
var ACTIONS = /* @__PURE__ */ new Set([
  "persist-on",
  "persist-off",
  "persist-recover",
  "check",
  "font-remove",
  "font-restore"
]);
var OUTCOMES = /* @__PURE__ */ new Set([
  "ok",
  "noop",
  "degraded",
  "compensated",
  "recovery_required",
  "failed"
]);
var REGIONS = /* @__PURE__ */ new Set(["us", "us-central", "us-mountain", "us-pacific", "us-arizona", "us-alaska", "us-hawaii", "eu", "jp", "sg", "cn", "au", "ca", "de", "fr"]);
function isTarget(value) {
  if (typeof value !== "object" || value === null) return false;
  const target = value;
  return (target.mode === "standard" || target.mode === "deep" || target.mode === "custom") && typeof target.region === "string" && REGIONS.has(target.region);
}
function isResolvedRegion(value) {
  if (typeof value !== "object" || value === null) return false;
  const region = value;
  return typeof region.code === "string" && REGIONS.has(region.code) && (region.source === "explicit" || region.source === "active" || region.source === "preferred" || region.source === "initial_default" || region.source === "auto");
}
function isHistoryRecordV2(value) {
  if (typeof value !== "object" || value === null) return false;
  const record = value;
  if (record.schemaVersion !== HISTORY_SCHEMA_VERSION) return false;
  if (typeof record.timestamp !== "string" || typeof record.action !== "string") return false;
  if (!ACTIONS.has(record.action) || !OUTCOMES.has(record.outcome)) return false;
  if (record.requested !== void 0 && record.requested !== null && !isTarget(record.requested)) return false;
  if (record.committed !== void 0 && record.committed !== null && !isTarget(record.committed)) return false;
  if (record.resolvedRegion !== void 0 && record.resolvedRegion !== null && !isResolvedRegion(record.resolvedRegion)) return false;
  if (record.preferredRegion !== void 0 && (typeof record.preferredRegion !== "string" || !REGIONS.has(record.preferredRegion))) return false;
  if (record.health !== void 0 && !["healthy", "degraded", "recovery_required"].includes(record.health)) return false;
  if (record.transactionId !== void 0 && record.transactionId !== null && typeof record.transactionId !== "string") return false;
  if (record.counts !== void 0) {
    const counts = record.counts;
    if (typeof counts !== "object" || counts === null || typeof counts.ok !== "number" || typeof counts.fail !== "number") return false;
  }
  if (record.score !== void 0 && typeof record.score !== "number") return false;
  return true;
}
function legacyOutcome(entry) {
  if (entry.fatal === true) return "failed";
  if (entry.rolledBack === true) return "compensated";
  if ((entry.fail ?? 0) > 0) return "failed";
  if ((entry.ok ?? 0) > 0) return "ok";
  return "noop";
}
function normalizeLegacyEntry(entry) {
  const action = ACTIONS.has(entry.action) ? entry.action : "check";
  const counts = entry.ok !== void 0 || entry.fail !== void 0 ? { ok: entry.ok ?? 0, fail: entry.fail ?? 0 } : void 0;
  return {
    schemaVersion: HISTORY_SCHEMA_VERSION,
    timestamp: entry.timestamp,
    action,
    outcome: legacyOutcome(entry),
    ...counts === void 0 ? {} : { counts },
    ...entry.rolledBack === true ? { rolledBack: true } : {},
    ...entry.score !== void 0 ? { score: entry.score } : {}
  };
}
function parseHistoryLine(line) {
  const trimmed = line.trim();
  if (trimmed.length === 0) return null;
  let parsed;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null) return null;
  const candidate = parsed;
  if (candidate.schemaVersion === HISTORY_SCHEMA_VERSION) {
    return isHistoryRecordV2(candidate) ? candidate : null;
  }
  if (candidate.schemaVersion === void 0) {
    if (typeof candidate.timestamp !== "string" || typeof candidate.action !== "string") return null;
    return normalizeLegacyEntry(candidate);
  }
  return null;
}
function serializeHistoryRecord(record) {
  return JSON.stringify(record);
}

// src/history/store.ts
import fs from "fs/promises";
import path from "path";
function historyFilePath(root = defaultPersistRoot(process.env)) {
  return path.join(root, "history.jsonl");
}
async function appendHistoryRecord(record, root) {
  try {
    const file = historyFilePath(root);
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.appendFile(file, serializeHistoryRecord(record) + "\n", "utf-8");
    return true;
  } catch {
    return false;
  }
}
async function readHistoryRecords(limit = 10, root) {
  let content;
  try {
    content = await fs.readFile(historyFilePath(root), "utf-8");
  } catch {
    return [];
  }
  const entries = [];
  for (const line of content.split("\n")) {
    const parsed = parseHistoryLine(line);
    if (parsed !== null) entries.push(parsed);
  }
  return entries.slice(-limit).reverse();
}

// src/fix/history.ts
async function readHistory(limit = 10, root) {
  return readHistoryRecords(limit, root);
}
async function recordCheck(score, root) {
  return appendHistoryRecord({
    schemaVersion: HISTORY_SCHEMA_VERSION,
    timestamp: (/* @__PURE__ */ new Date()).toISOString(),
    action: "check",
    outcome: "ok",
    score
  }, root);
}
async function recordFixSummary(action, summary, root) {
  const outcome = summary.fatal === true ? "failed" : summary.rolledBack === true ? "compensated" : summary.fail > 0 ? "failed" : summary.ok > 0 ? "ok" : "noop";
  return appendHistoryRecord({
    schemaVersion: HISTORY_SCHEMA_VERSION,
    timestamp: (/* @__PURE__ */ new Date()).toISOString(),
    action,
    outcome,
    counts: { ok: summary.ok, fail: summary.fail },
    ...summary.rolledBack === true ? { rolledBack: true } : {}
  }, root);
}
async function recordFontAction(action, root) {
  return appendHistoryRecord({
    schemaVersion: HISTORY_SCHEMA_VERSION,
    timestamp: (/* @__PURE__ */ new Date()).toISOString(),
    action,
    outcome: "ok"
  }, root);
}
async function recordPersistFacts(facts, root) {
  let transactionId = facts.transactionId;
  if (transactionId === void 0) {
    try {
      const stateRoot = root ?? defaultPersistRoot(process.env);
      const journal = await new TransactionJournalRepository(stateRoot, statePaths(stateRoot).journal).read();
      transactionId = journal?.transactionId ?? null;
    } catch {
      transactionId = null;
    }
  }
  return appendHistoryRecord({
    schemaVersion: HISTORY_SCHEMA_VERSION,
    timestamp: (/* @__PURE__ */ new Date()).toISOString(),
    action: facts.action,
    outcome: facts.outcome,
    ...facts.requested !== void 0 ? { requested: facts.requested } : {},
    ...facts.committed !== void 0 ? { committed: facts.committed } : {},
    ...facts.resolvedRegion !== void 0 ? { resolvedRegion: facts.resolvedRegion } : {},
    ...facts.preferredRegion !== void 0 ? { preferredRegion: facts.preferredRegion } : {},
    ...facts.health !== void 0 ? { health: facts.health } : {},
    ...transactionId !== null ? { transactionId } : {},
    ...facts.counts !== void 0 ? { counts: facts.counts } : {},
    ...facts.rolledBack === true ? { rolledBack: true } : {},
    ...facts.noOp === true ? { noOp: true } : {}
  }, root);
}

export {
  isPersistFixable,
  timezonePlugin,
  languagePlugin,
  localePlugin,
  createConsistencyPlugin,
  dnsPlugin,
  CHINESE_FONT_PATTERNS,
  isChineseFontFileName,
  isSafeFontFileName,
  fontsPlugin,
  baseUrlPlugin,
  proxyPlugin,
  winRegionPlugin,
  utcOffsetPlugin,
  detectRunningBrowsers,
  browserPolicyPlugin,
  findPreviewBrowsers,
  planFirefoxLocalePolicy,
  restoreFirefoxLocalePolicy,
  prepareFirefoxForcedRestore,
  runDetection,
  fetchIpIntelligence,
  readHistory,
  recordCheck,
  recordFixSummary,
  recordFontAction,
  recordPersistFacts
};
//# sourceMappingURL=chunk-ZQINTBLD.js.map
