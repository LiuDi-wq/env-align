import { createHash } from "node:crypto";

const SLOT = "brave.application_locale";

function isReadable(value) {
  return value === null || (value && typeof value.type === "string" && Object.hasOwn(value,"value"));
}

function same(a,b) {
  if (a === null || b === null) return a === b;
  return a.type === b.type && a.value === b.value;
}

function supportedValue(value) {
  return value === null || (value.type === "REG_SZ" && typeof value.value === "string");
}

function revisionFor(slot, current) {
  return createHash("sha256").update(JSON.stringify([slot,current?.type,current?.value])).digest("hex");
}

function desiredLocale(language) {
  if (typeof language !== "string") return null;
  try {
    const [locale] = Intl.getCanonicalLocales(language.split(".")[0].replaceAll("_","-"));
    return locale && new Intl.Locale(locale).region ? locale : null;
  } catch {
    return null;
  }
}

export function planBraveLocale({ machine, user }, language, approvedRevision = null, retainedBackup = null) {
  return planTextPolicy({machine,user}, SLOT, "界面语言", desiredLocale(language), approvedRevision, retainedBackup);
}

export function planBraveWebRtc({ machine, user }, _language, approvedRevision = null, retainedBackup = null) {
  return planTextPolicy({machine,user}, "brave.webrtc", "WebRTC IP 处理", "disable_non_proxied_udp", approvedRevision, retainedBackup);
}

export function planEdgeLanguages(status, language, approvedRevision, retainedBackup) {
  const locale = desiredLocale(language);
  const base = locale?.split("-")[0];
  return planTextPolicy(status,"edge.web_languages","网页首选语言",locale ? locale + "," + base : null,approvedRevision,retainedBackup,"Edge");
}

function planTextPolicy({ machine, user }, slot, label, value, approvedRevision, retainedBackup, browser = "Brave") {
  if (!isReadable(machine) || !isReadable(user)) {
    return {state:"unread",reason:"无法确认 " + browser + " 现有策略"};
  }
  if (machine !== null) return {state:"conflict",reason:browser + " 的" + label + "由计算机策略管理"};
  if (!supportedValue(user)) return {state:"conflict",reason:label + "的现有策略不是可安全替换的文本值"};
  if (value === null) return {state:"unavailable",reason:"没有可用的 Brave 界面语言地区代码"};
  const desired = {type:"REG_SZ",value};
  if (retainedBackup && !same(user,retainedBackup.written)) {
    return {state:"restore_pending",reason:"上次写入后策略已有变化"};
  }
  if (same(user,desired)) return {state:"unchanged"};
  if (!retainedBackup && user !== null && approvedRevision !== revisionFor(slot,user)) {
    return {state:"conflict",reason:"你已有 " + browser + " " + label + "策略",replaceRevision:revisionFor(slot,user)};
  }
  return {state:"ready",slot,
    backup:{original:retainedBackup ? retainedBackup.original : user,written:desired}};
}

export function planBraveLocaleRestore(user, backup, slot = SLOT) {
  if (!isReadable(user)) return {state:"unread"};
  if (!backup) return {state:"nothing_to_restore"};
  if (same(user,backup.original)) return {state:"restored"};
  if (!same(user,backup.written)) return {state:"kept"};
  return {state:"ready",slot,value:backup.original};
}
