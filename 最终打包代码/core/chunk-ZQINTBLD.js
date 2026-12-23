#!/usr/bin/env node
import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);
import {
  BROWSER_POLICY_SLOTS,
  BROWSER_POLICY_VALUE_NAMES,
  TransactionJournalRepository,
  defaultPersistRoot,
  desiredBrowserPolicies,
  statePaths
} from "./chunk-FWUSOEWI.js";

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
  const totalWeight = signals.reduce((sum, s) => sum + s.weight, 0);
  const rawScore = signals.reduce((sum, s) => sum + s.contribution, 0);
  if (totalWeight === 0) return 0;
  return Math.min(100, Math.round(rawScore / totalWeight * 100));
}
function getRiskLevel(score) {
  if (score >= 71) return "critical";
  if (score >= 51) return "high";
  if (score >= 21) return "medium";
  return "low";
}
function getAccessStatus(score) {
  if (score >= 70) return "restricted";
  if (score >= 40) return "possibly_supported";
  if (score > 0) return "unknown";
  return "supported";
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
    (s) => s.risk === "high" || s.risk === "critical" || s.risk === "medium"
  );
  for (const signal of actionable) {
    switch (signal.id) {
      case "timezone":
        recommendations.push("系统时区与目标地区不一致，运行 `envalign persist on` 对齐");
        break;
      case "language":
        recommendations.push("系统语言设置与目标地区不一致，运行 `envalign persist on` 对齐");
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
  const status = getAccessStatus(score);
  const recommendations = generateRecommendations(signals, score);
  return {
    score,
    riskLevel,
    status,
    region,
    matchedRegion: null,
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
  if (process.platform === "win32") {
    const env = { ...process.env };
    delete env.TZ;
    try {
      const script = "console.log(JSON.stringify({ timezone: Intl.DateTimeFormat().resolvedOptions().timeZone, offsetMinutes: -new Date().getTimezoneOffset() }))";
      const { stdout } = await execFileAsync(process.execPath, ["--input-type=module", "-e", script], { env, encoding: "utf8", windowsHide: true, timeout: 1e4 });
      const parsed = JSON.parse(stdout.trim());
      if (typeof parsed.timezone === "string" && parsed.timezone.length > 0 && Number.isFinite(parsed.offsetMinutes)) return Object.freeze(parsed);
    } catch (error) {
      console.warn("[system-state] 子进程时区探测失败，回落到进程内 Intl：", error instanceof Error ? error.message : String(error));
    }
  }
  return Object.freeze({ timezone: Intl.DateTimeFormat().resolvedOptions().timeZone, offsetMinutes: -(/* @__PURE__ */ new Date()).getTimezoneOffset() });
}

// src/detection/plugins/timezone.ts
var timezonePlugin = {
  id: "timezone",
  label: "系统时区",
  weight: 25,
  run: async (context) => {
    const timezone = (await systemState()).timezone;
    const isTarget2 = timezone === context.targetTimezone;
    let score = 0;
    let risk = "low";
    if (!isTarget2) {
      score = 0.5;
      risk = "medium";
    }
    return {
      id: "timezone",
      label: "系统时区",
      value: timezone,
      score,
      weight: 25,
      contribution: Math.round(score * 25),
      source: "system",
      risk
    };
  }
};

// src/detection/plugins/language.ts
var languagePlugin = {
  id: "language",
  label: "系统语言",
  weight: 20,
  run: async (context) => {
    const lang = await readUserEnvVar("LANG") || await readUserEnvVar("LC_ALL") || process.env.LANG || process.env.LANGUAGE || process.env.LC_ALL || "unknown";
    const isTarget2 = lang.includes(context.targetLang.split(".")[0] ?? "");
    let score = 0;
    let risk = "low";
    if (!isTarget2) {
      score = 0.5;
      risk = "medium";
    }
    return {
      id: "language",
      label: "系统语言",
      value: lang,
      score,
      weight: 20,
      contribution: Math.round(score * 20),
      source: "system",
      risk
    };
  }
};

// src/detection/plugins/locale.ts
var localePlugin = {
  id: "locale",
  label: "Intl Locale",
  weight: 6,
  run: async (context) => {
    const locale = await readUserLocale() || Intl.DateTimeFormat().resolvedOptions().locale;
    const isTarget2 = locale.includes(context.targetLang.split("_")[0] ?? "");
    let score = 0;
    let risk = "low";
    if (!isTarget2) {
      score = 0.5;
      risk = "medium";
    }
    return {
      id: "locale",
      label: "Intl Locale",
      value: locale,
      score,
      weight: 6,
      contribution: Math.round(score * 6),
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
    weight: 15,
    run: async (context) => {
      const timezone = (await systemState()).timezone;
      const locale = await readUserLocale() ?? Intl.DateTimeFormat().resolvedOptions().locale;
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
        weight: 15,
        contribution: Math.round(score * 15),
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
  return {
    id: "dns",
    label: "DNS 配置",
    weight: 8,
    run: async (_context) => {
      try {
        const ip = await lookupWithTimeout("api.anthropic.com", lookup, timeoutMs);
        if (isClashFakeIp(ip)) {
          return {
            id: "dns",
            label: "DNS 配置",
            value: `api.anthropic.com → ${ip}（Clash fake-ip，代理已接管）`,
            score: 0,
            weight: 8,
            contribution: 0,
            source: "network",
            risk: "low"
          };
        }
        if (isSuspiciousPrivateIp(ip)) {
          return {
            id: "dns",
            label: "DNS 配置",
            value: `api.anthropic.com → ${ip}（疑似污染/假地址）`,
            score: 0.75,
            weight: 8,
            contribution: 6,
            source: "network",
            risk: "medium"
          };
        }
        if (isCloudflareIp(ip)) {
          return {
            id: "dns",
            label: "DNS 配置",
            value: `api.anthropic.com → ${ip}（Cloudflare CDN）`,
            score: 0,
            weight: 8,
            contribution: 0,
            source: "network",
            risk: "low"
          };
        }
        const geoResponse = await fetch(`https://ipwho.is/${ip}`, {
          signal: AbortSignal.timeout(3e3)
        });
        if (!geoResponse.ok) {
          return {
            id: "dns",
            label: "DNS 配置",
            value: `api.anthropic.com → ${ip} (无法查询地理位置)`,
            score: 0,
            weight: 8,
            contribution: 0,
            source: "network",
            risk: "low",
            unread: true
          };
        }
        const geoData = await geoResponse.json();
        if (geoData.success === false) {
          return {
            id: "dns",
            label: "DNS 配置",
            value: `api.anthropic.com → ${ip} (无法查询地理位置)`,
            score: 0,
            weight: 8,
            contribution: 0,
            source: "network",
            risk: "low",
            unread: true
          };
        }
        const asStr = `${geoData.connection?.asn !== void 0 ? `AS${geoData.connection.asn}` : ""} ${geoData.connection?.org ?? ""}`.toUpperCase();
        if (asStr.includes("AS13335") || asStr.includes("CLOUDFLARE")) {
          return {
            id: "dns",
            label: "DNS 配置",
            value: `api.anthropic.com → ${ip}（Cloudflare CDN）`,
            score: 0,
            weight: 8,
            contribution: 0,
            source: "network",
            risk: "low"
          };
        }
        return {
          id: "dns",
          label: "DNS 配置",
          value: `api.anthropic.com → ${ip} (${geoData.country ?? geoData.country_code ?? "未知"})`,
          score: 0,
          weight: 8,
          contribution: 0,
          source: "network",
          risk: "low"
        };
      } catch {
        return {
          id: "dns",
          label: "DNS 配置",
          value: "DNS 解析失败（可能网络不可达）",
          score: 0,
          weight: 8,
          contribution: 0,
          source: "network",
          risk: "low",
            unread: true
        };
      }
    }
  };
}
var dnsPlugin = createDnsPlugin();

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
  weight: 10,
  run: async (_context) => {
    const chineseFonts = await detectChineseFonts();
    const hasChineseFonts = chineseFonts.length > 0;
    return {
      id: "fonts",
      label: "系统字体",
      value: hasChineseFonts ? `发现 ${chineseFonts.length} 个中文字体 (${chineseFonts.slice(0, 3).join(", ")}${chineseFonts.length > 3 ? "..." : ""})；系统内置字体不计偏差` : "未发现中文字体",
      score: 0,
      weight: 10,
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
  weight: 8,
  run: async (_context) => {
    const baseUrl = process.env.ANTHROPIC_BASE_URL;
    if (!baseUrl) {
      return {
        id: "base-url",
        label: "BASE_URL 域名",
        value: "(未设置)",
        score: 0,
        weight: 8,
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
      weight: 8,
      contribution: isSensitive ? 8 : 0,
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
  weight: 6,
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
      weight: 6,
      contribution: 0,
      source: "system",
      risk: "low",
            informational: true
    };
  }
};

// src/detection/plugins/win-region.ts
import { execFile as execFile3 } from "child_process";
function queryRegValue(keyPath, valueName) {
  return new Promise((resolve) => {
    execFile3(
      "reg",
      ["query", keyPath, "/v", valueName],
      { encoding: "utf-8", timeout: 3e3, windowsHide: true },
      (error, stdout) => {
        if (error) {
          resolve(null);
          return;
        }
        resolve(stdout);
      }
    );
  });
}
async function getWindowsLocaleName() {
  const output = await queryRegValue("HKCU\\Control Panel\\International", "LocaleName");
  if (output === null) return null;
  const match = output.match(/LocaleName\s+REG_SZ\s+(\S+)/);
  return match?.[1] ?? null;
}
var winRegionPlugin = {
  id: "win-region",
  label: "Windows 区域格式",
  weight: 4,
  run: async (context) => {
    const localeName = await getWindowsLocaleName();
    if (!localeName) {
      return {
        id: "win-region",
        label: "Windows 区域格式",
        value: "(无法读取)",
        score: 0,
        weight: 4,
        contribution: 0,
        source: "system",
        risk: "low",
            unread: true
      };
    }
    const expectedLocale = (context.targetLang.split(".")[0] ?? "").replace("_", "-").toLowerCase();
    const isTarget = localeName.toLowerCase() === expectedLocale;
    let risk;
    let score;
    if (isTarget) {
      risk = "low";
      score = 0;
    } else {
      risk = "medium";
      score = 0.5;
    }
    return {
      id: "win-region",
      label: "Windows 区域格式",
      value: localeName,
      score,
      weight: 4,
      contribution: score * 4,
      source: "system",
      risk
    };
  }
};

// src/detection/plugins/utc-offset.ts
var EXPECTED_OFFSETS = {
  "America/New_York": -300,
  "America/Los_Angeles": -480,
  "America/Chicago": -360,
  "America/Denver": -420,
  "America/Phoenix": -420,
  "America/Anchorage": -540,
  "Pacific/Honolulu": -600,
  "America/Toronto": -300,
  "Europe/London": 0,
  "Europe/Berlin": 60,
  "Europe/Paris": 60,
  "Asia/Tokyo": 540,
  "Asia/Singapore": 480,
  "Asia/Hong_Kong": 480,
  "Asia/Shanghai": 480,
  "Australia/Sydney": 600
};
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
  weight: 4,
  run: async (context) => {
    const actualOffset = (await systemState()).offsetMinutes;
    const expectedOffset = EXPECTED_OFFSETS[context.targetTimezone];
    const offsetStr = formatUtcOffset(actualOffset);
    if (expectedOffset === void 0) {
      return {
        id: "utc-offset",
        label: "UTC 偏移",
        value: offsetStr,
        score: 0,
        weight: 4,
        contribution: 0,
        source: "system",
        risk: "low"
      };
    }
    const diff = Math.abs(actualOffset - expectedOffset);
    const isMatch = diff <= 60;
    return {
      id: "utc-offset",
      label: "UTC 偏移",
      value: offsetStr,
      score: isMatch ? 0 : 1,
      weight: 4,
      contribution: isMatch ? 0 : 4,
      source: "system",
      risk: isMatch ? "low" : "medium"
    };
  }
};

// src/detection/plugins/browser-policy.ts
var SLOT_LABELS = {
  [BROWSER_POLICY_VALUE_NAMES.acceptLanguage]: "AcceptLanguage",
  [BROWSER_POLICY_VALUE_NAMES.webrtc]: "WebRTC 防泄漏",
  [BROWSER_POLICY_VALUE_NAMES.applicationLocale]: "ApplicationLocale"
};
var MANAGED_BROWSERS = ["chrome", "edge"];
var browserPolicyPlugin = {
  id: "browser-policy",
  label: "浏览器策略",
  weight: 5,
  run: async (context) => {
    const targets = desiredBrowserPolicies(context.targetLang);
    const entries = await Promise.all(
      MANAGED_BROWSERS.map(async (browser) => [browser, await readPolicyValues(browser)])
    );
    const valuesByBrowser = Object.fromEntries(entries);
    const badSlots = [];
    for (const slot of BROWSER_POLICY_SLOTS) {
      const current = valuesByBrowser[slot.browser][slot.valueName] ?? null;
      if (current !== targets[slot.id]) {
        const name = SLOT_LABELS[slot.valueName] ?? slot.valueName;
        badSlots.push(`${BROWSER_LABELS[slot.browser]}/${name}=${current ?? "(未设置)"}`);
      }
    }
    const total = BROWSER_POLICY_SLOTS.length;
    const score = badSlots.length / total;
    const risk = badSlots.length === 0 ? "low" : badSlots.length <= 2 ? "medium" : "high";
    return {
      id: "browser-policy",
      label: "浏览器策略",
      value: badSlots.length === 0 ? `已就位（${total}/${total} 槽位规范）` : `${badSlots.length}/${total} 槽位异常：${badSlots.join("；")}`,
      score,
      weight: 5,
      contribution: Math.round(score * 5),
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
    weight: 13,
    contribution: 13,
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
    weight: 15,
    contribution: 15,
    source: "network",
    risk: "high"
  };
}
function createIpIntelligencePlugins(ipIntel) {
  if (ipIntel === null) return [];
  const plugins = [];
  if (ipIntel.ipType === "datacenter") {
    plugins.push({ id: "ip-datacenter", label: "数据中心 IP", weight: 13, run: async () => datacenterSignal(ipIntel) });
  }
  if (!ipIntel.multiSourceConsistent) {
    plugins.push({ id: "ip-multi-source", label: "多源不一致", weight: 15, run: async () => multiSourceSignal(ipIntel) });
  }
  return plugins;
}

// src/detection/runner.ts
async function runDetection(regionCode, targetTimezone, targetLang, ipIntel, onEvent) {
  const context = { targetTimezone, targetLang };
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
var IP_INTEL_CACHE_TTL_MS = 6e4;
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
  runDetection,
  fetchIpIntelligence,
  readHistory,
  recordCheck,
  recordFixSummary,
  recordFontAction,
  recordPersistFacts
};
//# sourceMappingURL=chunk-ZQINTBLD.js.map
