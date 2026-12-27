// 诊断包：把运行日志、操作记录和状态摘要打成一个 zip，只存在本机，不联网、不上传。
// 只读取信息，不改任何设置。备份里的原设置、浏览器数据、模板名字都不放进去。
import { createHash, randomUUID } from "crypto";
import { execFile } from "child_process";
import { createReadStream, createWriteStream, rmSync } from "fs";
import { appendFile, copyFile, mkdir, open, readdir, readFile, rename, rm, stat, statfs, writeFile } from "fs/promises";
import os from "os";
import path from "path";
import { pipeline } from "stream/promises";
import { fileURLToPath } from "url";
import { crc32, deflateRawSync } from "zlib";
import { defaultPersistRoot } from "./chunk-FWUSOEWI.js";
import { readHistory } from "./chunk-ZQINTBLD.js";

export const BUILD = Object.freeze({ version: "0.2.0-rc.2", build: "安全修正10", date: "2026-12-27" });
const APP_ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const LOG_LIMIT = 256 * 1024;
const OPERATIONS_LOG = "operations.log";
const logDirectory = () => path.join(defaultPersistRoot(process.env), "logs");

// ── 隐藏敏感内容 ──
const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
function personalWords() {
  const words = [];
  try { words.push([os.userInfo().username, "<用户名>"]); } catch { }
  words.push([process.env.USERNAME, "<用户名>"], [path.basename(os.homedir()), "<用户名>"], [os.hostname(), "<电脑名>"], [process.env.COMPUTERNAME, "<电脑名>"]);
  // 太短的名字到处都会碰上，只在路径里隐藏
  return words.filter(([word]) => typeof word === "string" && word.length >= (/^[\x20-\x7e]*$/u.test(word) ? 3 : 2)).sort((a, b) => b[0].length - a[0].length);
}
/** 返回隐藏后的文字；counts 里记下每种藏了几处。 */
export function redact(input, counts = {}) {
  const hide = (text, pattern, label, replacement) => text.replace(pattern, (...match) => {
    const result = typeof replacement === "function" ? replacement(...match) : replacement;
    if (result !== match[0]) counts[label] = (counts[label] ?? 0) + 1;
    return result;
  });
  let text = String(input);
  text = hide(text, /-----BEGIN[\s\S]*?(?:-----END[^\r\n]*?-----|$)/gu, "密钥", "<已隐藏>");
  text = hide(text, /([?&](?:token|session|key|secret|password|code)=)[^&\s"'<>]+/giu, "令牌和密码", (_, name) => `${name}<已隐藏>`);
  text = hide(text, /((?:https?|socks5?):\/\/)[^\s/@"'<>]+@/giu, "令牌和密码", (_, scheme) => `${scheme}<已隐藏>@`);
  text = hide(text, /\b(authorization|proxy-authorization|cookie|set-cookie)(\s*[:=]\s*)[^\r\n]+/giu, "令牌和密码", (_, name, sign) => `${name}${sign}<已隐藏>`);
  text = hide(text, /(["']?[\w.-]*(?:token|secret|password|passwd|api[_-]?key|session[_-]?id|密码|口令|令牌)["']?\s*[:=：]\s*)(?:"[^"\r\n]*"|'[^'\r\n]*'|[^\s,;"'<]+)/giu, "令牌和密码", (_, name) => `${name}<已隐藏>`);
  text = hide(text, /\b(?:sk|pk|ghp|gho|xox[abp])[-_][A-Za-z0-9_-]{8,}/gu, "令牌和密码", "<已隐藏>");
  text = hide(text, /(?<![A-Za-z0-9+/_=-])(?=[A-Za-z0-9+/_-]*\d)(?=[A-Za-z0-9+/_-]*[A-Za-z])[A-Za-z0-9+/_-]{40,}={0,2}/gu, "令牌和密码", (whole) => /^\/{1,3}(?:[^/+=]{1,32}\/){3}/u.test(whole) ? whole : "<已隐藏>"); // 文件路径要留着，不然看不出错在哪
  text = hide(text, /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/gu, "邮箱", "<邮箱>");
  text = hide(text, /(?<![\d.])(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)(?!\.?\d)/gu, "IP 地址", "<IP>");
  text = hide(text, /(?<![0-9A-Fa-f:])(?:(?:[0-9A-Fa-f]{1,4}:){7}[0-9A-Fa-f]{1,4}|(?:[0-9A-Fa-f]{1,4}:){1,6}(?::[0-9A-Fa-f]{1,4}){1,6}|(?:[0-9A-Fa-f]{1,4}:){2,7}:|::1)(?![0-9A-Fa-f:])/gu, "IP 地址", "<IP>");
  text = hide(text, /([A-Za-z]:(?:\\\\?|\/)Users(?:\\\\?|\/))[^\\/\r\n"'<>|:*?]+/gu, "用户名和电脑名", (_, head) => `${head}<用户名>`);
  text = hide(text, /(\/(?:home|Users)\/)[^/\s"'<>]+/gu, "用户名和电脑名", (_, head) => `${head}<用户名>`);
  for (const [word, label] of personalWords()) {
    text = hide(text, new RegExp(`(?<![\\p{L}\\p{N}_])${escapeRegExp(word)}(?![\\p{L}\\p{N}_])`, "giu"), "用户名和电脑名", label);
  }
  return text;
}

// ── 操作日志 ──（写不进去也不能影响正常操作）
let writing = Promise.resolve();
export function logOperation(level, message) {
  const line = `${new Date().toISOString()} ${level} ${redact(message).replace(/\s*[\r\n]+\s*/gu, " | ").slice(0, 2000)}\n`;
  writing = writing.then(async () => {
    const file = path.join(logDirectory(), OPERATIONS_LOG);
    await mkdir(path.dirname(file), { recursive: true });
    const size = await stat(file).then((info) => info.size, () => 0);
    if (size > LOG_LIMIT) await rename(file, `${file}.1`);
    await appendFile(file, line, "utf8");
  }).catch(() => void 0);
  return writing;
}
const ACTION_NAMES = { "persist-on": "启动", "persist-off": "还原", "persist-recover": "继续恢复", check: "检测", "font-remove": "移除字体", "font-restore": "还原字体" };
const OUTCOME_NAMES = { ok: "成功", noop: "没有变化", degraded: "大部分成功", compensated: "没成功，已退回", recovery_required: "没做完", failed: "失败" };
const MODE_NAMES = { daily: "没有开启", standard: "标准", deep: "深度", custom: "自定义" };
const describeTarget = (target) => target ? `${MODE_NAMES[target.mode] ?? target.mode}，地区 ${target.region}${target.steps ? `，项目 ${target.steps.join("、")}` : ""}` : "";
/** 界面后台广播的消息里，只挑操作的开始、失败和结束来记。 */
export function logGuiEvent(event) {
  if (event.type === "step-start") return logOperation("INFO", `开始：${event.stepId === "fonts" ? "还原字体" : event.target ? `启动（${describeTarget(event.target)}）` : event.name}`);
  if (event.type === "progress") {
    if (event.wait) return logOperation("INFO", `等 Windows 自己写完，约 ${event.wait} 秒`);
    const active = event.steps.findIndex((step) => step.phase === "applying" || step.phase === "compensating");
    return active < 0 ? void 0 : logOperation("INFO", `第 ${active + 1}/${event.steps.length} 步：${event.steps[active].phase === "compensating" ? "改回" : "正在改"}${event.steps[active].name}`);
  }
  if (event.type === "step-fail") return logOperation("ERROR", `失败：${event.error}`);
  if (event.type === "summary") return logOperation(event.fail > 0 ? "ERROR" : "INFO", `结束：成功 ${event.ok}，失败 ${event.fail}${event.rolledBack ? "，已退回" : ""}${event.degraded?.length ? `，有 ${event.degraded.length} 项没改成` : ""}`);
  return void 0;
}

// ── 扫描：只查不改，查到原因就说怎么办 ──
const FILE_LIST = "core/files.json";
async function scanFiles() {
  let list;
  try {
    list = JSON.parse(await readFile(path.join(APP_ROOT, FILE_LIST), "utf8"));
  } catch (error) {
    return error?.code === "ENOENT" ? { skipped: "没有文件清单，没法核对" } : { cause: "软件的文件清单坏了", fix: "重新安装一次。模板和备份不会丢", kind: "files" };
  }
  const bad = [];
  for (const [name, expected] of Object.entries(list)) {
    const actual = await readFile(path.join(APP_ROOT, name)).then((data) => createHash("sha256").update(data).digest("hex"), () => null);
    if (actual !== expected) bad.push(`${name}${actual === null ? "（不见了或读不了）" : "（内容不对）"}`);
  }
  if (bad.length === 0) return { good: `${Object.keys(list).length} 个文件都完好` };
  return { cause: `软件自己的文件坏了 ${bad.length} 个：${bad.slice(0, 5).join("、")}${bad.length > 5 ? " 等" : ""}`, fix: "重新安装一次，模板和备份不会丢。装完又坏，多半是安全软件删的，请把本软件加进它的信任名单", kind: "files" };
}
async function scanDataFolder() {
  const root = defaultPersistRoot(process.env), probe = path.join(root, `scan-${process.pid}.tmp`);
  try {
    await mkdir(root, { recursive: true });
    const space = await statfs(root).catch(() => null);
    const free = space ? space.bavail * space.bsize : null;
    if (free !== null && free < 50 * 1024 * 1024) return { cause: `磁盘快满了，只剩 ${formatSize(free)}`, fix: "清出一些空间，再试一次", kind: "space" };
    await writeFile(probe, "x");
    return { good: "能写" };
  } catch (error) {
    return { cause: `数据文件夹写不进去（${error?.code ?? error}）`, fix: "看看安全软件有没有拦住本软件。它常叫“受控文件夹访问”或“勒索防护”，把本软件加进允许名单", kind: "folder" };
  } finally {
    await rm(probe, { force: true }).catch(() => void 0);
  }
}
async function scanPowerShell() {
  const started = Date.now();
  const { error, output } = await new Promise((resolve) => {
    execFile("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", "$ExecutionContext.SessionState.LanguageMode"], { encoding: "utf8", windowsHide: true, timeout: 2e4 }, (error, stdout) => resolve({ error, output: stdout.trim() }));
  });
  const seconds = Math.round((Date.now() - started) / 1000);
  if (error?.killed) return { cause: "PowerShell 20 秒都没反应，改设置要靠它", fix: "多半是电脑太忙或安全软件在检查。等几分钟再试，还不行就重启电脑", kind: "powershell" };
  if (error) return { cause: "PowerShell 打不开，改设置要靠它", fix: "看看安全软件有没有拦住 PowerShell，或问管这台电脑的人是不是禁用了", kind: "powershell" };
  if (output !== "FullLanguage") return { cause: `PowerShell 被限制了（${output || "没有回答"}），改设置要靠它`, fix: "一般是公司或学校的规定，请找管这台电脑的人", kind: "powershell" };
  if (seconds >= 8) return { cause: `PowerShell 很慢，光打开就用了 ${seconds} 秒`, fix: "电脑可能太忙。关掉一些别的软件再试", kind: "slow" };
  return { good: `正常，用了 ${seconds} 秒` };
}
async function scanUnfinished(getStatus, busy) {
  if (busy) return { skipped: "正在操作，等做完才能查" };
  const status = await getStatus();
  if (status.health === "recovery_required") return { cause: "上次的操作没有做完", fix: "点“继续恢复”，会接着做完", kind: "unfinished" };
  return { good: "没有做到一半的操作" };
}
/** quick：窗口打不开时用，只查跟打开有关的，不查 PowerShell 和没做完的操作。 */
export async function scan({ getStatus, busy = "", quick = false } = {}) {
  const checks = [["软件文件", scanFiles], ["数据文件夹", scanDataFolder]];
  if (!quick) checks.push(["PowerShell", scanPowerShell], ["没做完的操作", () => scanUnfinished(getStatus, busy)]);
  const results = await Promise.all(checks.map(async ([name, check]) => ({ name, ...await check().catch((error) => ({ skipped: `没查成：${error instanceof Error ? error.message : String(error)}` })) })));
  const problems = results.filter((result) => result.cause);
  if (problems.length > 0) await logOperation("WARN", `扫描查到：${problems.map((problem) => problem.cause).join("；")}`);
  return { results, problems };
}
export function describeScan({ results, problems }) {
  return [
    problems.length ? "查到的原因：" : "没查出原因。",
    ...problems.map((problem) => `  ${problem.cause}。\n  怎么办：${problem.fix}。`), "",
    "查过这些：", ...results.map((result) => `  ${result.name}：${result.cause ? "有问题" : result.good ?? result.skipped}`)
  ].join("\n") + "\n";
}

// ── 打 zip ──
/** 一段一段地给出 zip 的内容。文件要么带 data，要么是附件（path、size、crc），附件不管多大都不整个读进内存。 */
export async function* zipParts(files, when) {
  const time = when.getHours() << 11 | when.getMinutes() << 5 | when.getSeconds() >> 1;
  const date = when.getFullYear() - 1980 << 9 | when.getMonth() + 1 << 5 | when.getDate();
  const central = [];
  let offset = 0;
  for (const file of files) {
    const name = Buffer.from(file.name, "utf8"), raw = file.data === void 0 ? null : Buffer.from(file.data), packed = raw && deflateRawSync(raw);
    const size = raw ? raw.length : file.size, packedSize = packed ? packed.length : file.size;
    const shared = Buffer.alloc(26);
    shared.writeUInt16LE(20, 0);
    shared.writeUInt16LE(0x0800, 2);
    // 视频、图片本来就压过，附件原样放，不再压
    shared.writeUInt16LE(packed ? 8 : 0, 4);
    shared.writeUInt16LE(time, 6);
    shared.writeUInt16LE(date, 8);
    shared.writeUInt32LE(raw ? crc32(raw) : file.crc, 10);
    shared.writeUInt32LE(packedSize, 14);
    shared.writeUInt32LE(size, 18);
    shared.writeUInt16LE(name.length, 22);
    yield Buffer.concat([Buffer.from([0x50, 0x4b, 3, 4]), shared, name]);
    if (packed) yield packed;
    else yield* createReadStream(file.path);
    const tail = Buffer.alloc(14);
    tail.writeUInt32LE(offset, 10);
    central.push(Buffer.from([0x50, 0x4b, 1, 2, 20, 0]), shared, tail, name);
    offset += 30 + name.length + packedSize;
  }
  const directory = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  yield Buffer.concat([directory, end]);
}
const packParts = (pack) => zipParts([...pack.files, ...pack.attachments.map((item) => ({ ...item, name: `附件/${item.name}` }))], pack.when);

// ── 附件：什么格式都收，原样存，不打开、不上传 ──
const ATTACHMENT_LIMIT = 2 * 1024 * 1024 * 1024;
// 每个进程用自己的，命令行导出时不会碰到界面里正在加的附件
const STAGING = "envalign-attachments-";
const stagingFolder = () => path.join(os.tmpdir(), STAGING + process.pid);
/** 清掉自己的；上次被强行关掉、没来得及清的也一起清。 */
async function clearStaging() {
  for (const name of await readdir(os.tmpdir()).catch(() => [])) {
    if (!name.startsWith(STAGING)) continue;
    const pid = Number(name.slice(STAGING.length));
    if (!Number.isInteger(pid) || pid <= 0) continue;
    if (pid !== process.pid) {
      try {
        process.kill(pid, 0);
        continue;
      } catch (error) {
        if (error?.code !== "ESRCH") continue;
      }
    }
    await rm(path.join(os.tmpdir(), name), { recursive: true, force: true }).catch(() => void 0);
  }
}
/** 换掉 Windows 不许用在文件名里的字；重名的加编号。 */
export function attachmentNames(names) {
  const used = new Set();
  return names.map((name) => {
    let clean = String(name).replace(/[<>:"/\\|?*\u0000-\u001f]/gu, "_").replace(/[. ]+$/u, "") || "附件";
    if (/^(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$)/iu.test(clean)) clean = `_${clean}`;
    const extension = path.extname(clean).slice(0, 20), base = [...clean.slice(0, clean.length - path.extname(clean).length)].slice(0, 80).join("");
    let result = base + extension;
    for (let count = 2; used.has(result.toLowerCase()); count += 1) result = `${base} (${count})${extension}`;
    used.add(result.toLowerCase());
    return result;
  });
}
/** 边收边存到临时文件夹，顺便算好校验。大小和说好的对不上就不要。 */
export async function receiveAttachment(pack, index, stream) {
  const item = pack.attachments[index];
  if (!item) throw new Error("没有这个附件");
  const folder = path.join(stagingFolder(), pack.id), file = path.join(folder, String(index));
  await mkdir(folder, { recursive: true });
  let size = 0, crc = 0;
  try {
    await pipeline(stream, async function* (source) {
      for await (const part of source) {
        size += part.length;
        if (size > item.size) throw new Error("附件大小对不上");
        crc = crc32(part, crc);
        yield part;
      }
    }, createWriteStream(file));
    if (size !== item.size) throw new Error("附件没有传完");
  } catch (error) {
    await rm(file, { force: true }).catch(() => void 0);
    throw error;
  }
  Object.assign(item, { path: file, crc });
}
export const attachmentsReady = (pack) => pack.attachments.every((item) => item.path !== void 0);
process.once("exit", () => {
  try { rmSync(stagingFolder(), { recursive: true, force: true }); } catch { }
});

// ── 收集内容 ──
const pad = (value) => String(value).padStart(2, "0");
const localTime = (when) => `${when.getFullYear()}-${pad(when.getMonth() + 1)}-${pad(when.getDate())} ${pad(when.getHours())}:${pad(when.getMinutes())}:${pad(when.getSeconds())}`;
const failure = (error) => `读不到：${error instanceof Error ? error.message : String(error)}`;
/** 日志太长时只取最后一段。 */
async function readTail(file) {
  let handle;
  try {
    handle = await open(file, "r");
    const { size } = await handle.stat();
    const length = Math.min(size, LOG_LIMIT), buffer = Buffer.alloc(length);
    await handle.read(buffer, 0, length, size - length);
    const text = buffer.toString("utf8");
    return size > length ? `（前面太长，只留最后 ${LOG_LIMIT / 1024} KB）\n${text.slice(text.indexOf("\n") + 1)}` : text;
  } catch (error) {
    if (error?.code === "ENOENT") return null;
    return `${failure(error)}\n`;
  } finally {
    await handle?.close().catch(() => void 0);
  }
}
async function fingerprint(relative) {
  try {
    return createHash("sha256").update(await readFile(path.join(APP_ROOT, relative))).digest("hex").slice(0, 16);
  } catch (error) {
    return error?.code === "ENOENT" ? "没有这个文件" : failure(error);
  }
}
const PROGRAM_FILES = ["EnvAlign.exe", "core/chunk-FWUSOEWI.js", "core/chunk-KWRE6FSB.js", "core/chunk-ZQINTBLD.js", "core/index.js", "core/diagnostics.js", "assets/gui/app.js"];
async function describeSummary({ when, getStatus, busy, desktopLog }) {
  const lines = [
    `生成时间：${localTime(when)}（世界时 ${when.toISOString()}）`,
    `软件版本：${BUILD.version} ${BUILD.build}（${BUILD.date}）`,
    `Windows：${os.version()}，版本号 ${os.release()}，${os.arch()}`,
    `WebView2：${[...(desktopLog ?? "").matchAll(/webview2 runtime ([^\r\n]+)/gu)].at(-1)?.[1] ?? "日志里没有"}`,
    `Node：${process.version}`,
    ""
  ];
  try {
    const status = await getStatus();
    lines.push(`现在：${MODE_NAMES[status.mode] ?? status.mode}${status.target ? `（${describeTarget(status.target)}）` : ""}`, `健康：${{ healthy: "正常", degraded: "部分浏览器策略没改成", recovery_required: "上次没做完，要点“继续恢复”" }[status.health] ?? status.health}`, `没做完的操作：${status.transaction?.kind === "none" ? "没有" : status.transaction?.kind}`, `没改成的项目：${status.degradation?.length ?? 0} 个`);
  } catch (error) {
    lines.push(`现在：${failure(error)}`);
  }
  if (busy) lines.push(`正在进行：${busy}`);
  const root = defaultPersistRoot(process.env);
  try {
    const list = JSON.parse(await readFile(path.join(root, "templates", "list.json"), "utf8"));
    const own = (await readdir(path.join(root, "templates"))).filter((name) => name.endsWith(".json") && name !== "list.json").length;
    lines.push(`点 ×：${list.background === true ? "留在后台" : "直接关闭"}`, `自己的模板：${own} 个（名字不写）`, `默认模板：${["standard", "deep"].includes(list.defaultId) ? MODE_NAMES[list.defaultId] : list.defaultId ? "自己的模板" : "没有设"}`);
  } catch (error) {
    lines.push(error?.code === "ENOENT" ? "模板设置：还没有保存过" : `模板设置：${failure(error)}`);
  }
  lines.push("", "数据文件夹里有什么（只列名字和大小，不放内容）：");
  try {
    for (const entry of (await readdir(root, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) {
      const info = await stat(path.join(root, entry.name)).catch(() => null);
      lines.push(entry.isDirectory() ? `  ${entry.name}\\` : `  ${entry.name}  ${info?.size ?? "?"} 字节  ${info ? localTime(info.mtime) : ""}`);
    }
  } catch (error) {
    lines.push(error?.code === "ENOENT" ? "  还没有这个文件夹" : `  ${failure(error)}`);
  }
  lines.push("", "程序文件校验（SHA-256 前 16 位，用来看文件有没有坏）：");
  for (const file of PROGRAM_FILES) lines.push(`  ${file}  ${await fingerprint(file)}`);
  return lines.join("\n") + "\n";
}
async function describeHistory() {
  const records = await readHistory(50);
  if (records.length === 0) return "还没有操作记录。\n";
  return ["最近 50 次，新的在上面。", ...records.map((record) => {
    const target = describeTarget(record.requested ?? record.committed);
    return [localTime(new Date(record.timestamp)), ACTION_NAMES[record.action] ?? record.action, OUTCOME_NAMES[record.outcome] ?? record.outcome, target, record.score === void 0 ? "" : `偏差分 ${record.score}`].filter(Boolean).join("  ");
  })].join("\n") + "\n";
}
export const NOTE_FIELDS = Object.freeze([["did", "做了什么"], ["saw", "看到什么"], ["expected", "本来期待什么"], ["when", "什么时候出现"]]);
const IDEA_FIELDS = Object.freeze([["want", "想要什么"], ["why", "现在哪里不方便"], ["how", "希望怎么用"]]);
export function describeNote(note, fields = NOTE_FIELDS) {
  return fields.map(([key, label]) => `【${label}】\n${String(note?.[key] ?? "").trim() || "（没填）"}\n`).join("\n") + `\n【软件版本】\n${BUILD.version} ${BUILD.build}\n`;
}
const HIDDEN_KINDS = "密码、令牌、密钥、IP 地址、邮箱、用户名、电脑名";
/** 收集并打包，全在内存里。用户点了保存才写文件。idea：只是提想法，不放日志。 */
export async function buildPackage({ getStatus, busy = "", note, pageErrors = [], idea = false, attachments = [] } = {}) {
  const names = attachmentNames(attachments.map((item) => item.name));
  const extra = attachments.map((item, index) => ({ name: names[index], size: Number(item.size) }));
  if (extra.some((item) => !Number.isSafeInteger(item.size) || item.size < 0)) throw new Error("附件大小不对");
  if (extra.reduce((sum, item) => sum + item.size, 0) > ATTACHMENT_LIMIT) throw new Error("附件加起来超过 2 GB，太大了，请少放几个");
  if (extra.length > 200) throw new Error("附件最多放 200 个");
  const fields = idea ? IDEA_FIELDS : NOTE_FIELDS;
  const when = new Date(), counts = {}, files = [];
  await writing;
  const directory = logDirectory(), logs = [];
  if (!idea) for (const [name, what] of [["desktop.log", "启动器日志：打开、关闭、窗口和图标"], ["desktop.log.1", "启动器日志，更早的"], [OPERATIONS_LOG, "操作日志：启动、还原、检测和报错"], [`${OPERATIONS_LOG}.1`, "操作日志，更早的"]]) {
    const text = await readTail(path.join(directory, name));
    if (text !== null && text !== "") logs.push({ name: `日志/${name.replace(/\.log\.1$/u, "_更早.log")}`, what, text });
  }
  const add = (name, what, text) => {
    const clean = redact(text, counts).replace(/\r?\n/gu, "\r\n");
    files.push({ name, what, text: clean, data: Buffer.from(`\ufeff${clean}`, "utf8") });
  };
  if (note && fields.some(([key]) => String(note[key] ?? "").trim() !== "")) add(idea ? "我的想法.txt" : "问题描述.txt", "你刚才填的话", describeNote(note, fields));
  add("状态摘要.txt", "软件和 Windows 的版本，现在开没开", await describeSummary({ when, getStatus, busy, desktopLog: logs.find((log) => log.name.endsWith("desktop.log"))?.text }));
  const readRest = async () => {
    add("扫描结果.txt", "自动查一遍哪里可能出错", describeScan(await scan({ getStatus, busy })));
    add("操作记录.txt", "最近 50 次操作和结果", await describeHistory().catch((error) => `${failure(error)}\n`));
    const errors = [...logs.flatMap((log) => log.text.split(/\r?\n/u).filter((line) => /\b(?:ERROR|WARN)\b/u.test(line)).map((line) => `${log.name}  ${line}`)), ...pageErrors.slice(-50).map((line) => `界面  ${String(line).slice(0, 2000)}`)];
    add("错误记录.txt", "从日志里挑出来的报错", errors.length ? errors.slice(-300).join("\n") + "\n" : "没有错误记录。\n");
    for (const log of logs) add(log.name, log.what, log.text);
  };
  if (!idea) await readRest();
  const hidden = Object.entries(counts).map(([kind, count]) => `${kind} ${count} 处`).join("，");
  const readme = [
    idea ? "环境特征对齐器：想法" : "环境特征对齐器：诊断包", "",
    "只存在这台电脑上，软件不会上传。要不要发出去、发给谁，由你决定。", "",
    "里面有：", ...files.map((file) => `  ${file.name}：${file.what}`), "",
    ...extra.length ? ["附件（原样放进来，里面的内容没有隐藏）：", ...extra.map((item) => `  附件/${item.name}（${formatSize(item.size)}）`), ""] : [],
    `已经隐藏：${HIDDEN_KINDS}。${hidden ? `这次藏了：${hidden}。` : "这次没有碰到。"}`,
    "没有放进来：备份里的原设置、浏览器数据、模板名字。软件也不会自己截图。", "",
    "自动隐藏可能有漏的，发出去之前请自己看一眼。截图也要自己看过再发。", "",
    "反馈的时候，请说清这几样（填过的在单独的文件里，没填的照着补）：", ...fields.map(([, label]) => `  ${label}：`), "",
    "最好附一张截图：按 Win + Shift + S 自己截。", ""
  ].join("\r\n");
  files.unshift({ name: "先看我.txt", what: "这个包的说明", text: readme, data: Buffer.from(`\ufeff${readme}`, "utf8") });
  const stamp = localTime(when).replace(" ", "_").replaceAll(":", "");
  const pack = { id: randomUUID(), fileName: `${idea ? "想法" : "诊断包"}_${stamp}.zip`, files, hidden, when, attachments: extra, zipSize: 0 };
  for await (const part of zipParts(files, when)) pack.zipSize += part.length;
  for (const item of extra) pack.zipSize += item.size + 76 + 2 * Buffer.byteLength(`附件/${item.name}`);
  return pack;
}

// ── 保存 ──
export const FEEDBACK_FOLDER = "问题和创意反馈";
/** 桌面可能被挪到 OneDrive 或别的盘，以 Windows 记的位置为准。 */
export async function desktopDirectory() {
  // 用 base64 传回来，中文路径才不会变成乱码
  const output = await new Promise((resolve) => {
    execFile("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", "[Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes([Environment]::GetFolderPath('Desktop')))"], { encoding: "utf8", windowsHide: true, timeout: 15e3 }, (error, stdout) => resolve(error ? "" : stdout.trim()));
  });
  const found = Buffer.from(output, "base64").toString("utf8");
  if (path.isAbsolute(found) && await stat(found).then((info) => info.isDirectory(), () => false)) return found;
  return path.join(os.homedir(), "Desktop");
}
/** 存两样：能直接打开看的文件夹，和拿来发的压缩包。返回压缩包的位置。
 * 没指定位置就存到桌面的“问题和创意反馈”；桌面写不进去（被保护、没有这个文件夹）就存到软件的数据文件夹。 */
export async function savePackage(pack, directory) {
  const write = async (folder) => {
    const file = path.join(folder, pack.fileName), originals = file.replace(/\.zip$/u, "");
    await mkdir(originals);
    try {
      for (const { name, data } of pack.files) {
        await mkdir(path.dirname(path.join(originals, name)), { recursive: true });
        await writeFile(path.join(originals, name), data, { flag: "wx" });
      }
      if (pack.attachments.length > 0) await mkdir(path.join(originals, "附件"));
      for (const item of pack.attachments) await copyFile(item.path, path.join(originals, "附件", item.name));
      await pipeline(packParts(pack), createWriteStream(file, { flags: "wx" })).catch(async (error) => {
        if (error?.code !== "EEXIST") await rm(file, { force: true });
        throw error;
      });
    } catch (error) {
      // 没存全就把刚建的这个文件夹收走，不留半份
      await rm(originals, { recursive: true, force: true }).catch(() => void 0);
      throw error;
    }
    return file;
  };
  if (directory !== void 0) {
    const chosen = path.resolve(directory);
    await mkdir(chosen, { recursive: true });
    return write(chosen);
  }
  const [first, second] = await feedbackFolders();
  try {
    // 桌面本身不在时不要凭空造一个
    await mkdir(first).catch((error) => { if (error?.code !== "EEXIST") throw error; });
    return await write(first);
  } catch (error) {
    if (error?.code === "EEXIST") throw error;
    await mkdir(second, { recursive: true });
    return write(second);
  }
}
/** 反馈都放在一个文件夹里：先放桌面，桌面写不进去才放数据文件夹。 */
async function feedbackFolders() {
  return [path.join(await desktopDirectory(), FEEDBACK_FOLDER), path.join(defaultPersistRoot(process.env), FEEDBACK_FOLDER)];
}
/** 打开反馈文件夹；还没有存过就返回 null，不新建空文件夹。 */
export async function openFeedbackFolder() {
  for (const folder of await feedbackFolders()) {
    if (await stat(folder).then((info) => info.isDirectory(), () => false)) {
      execFile("explorer.exe", [folder], () => void 0);
      return folder;
    }
  }
  return null;
}
/** 直接下载时用：把整个压缩包写给浏览器。 */
export const sendPackage = (pack, response) => pipeline(packParts(pack), response);
export { clearStaging as clearAttachments };

// ── 写到一半的反馈 ──（关掉软件再打开还在；存好就删）
const draftFile = () => path.join(defaultPersistRoot(process.env), "feedback-draft.json");
let draftQueue = Promise.resolve();
export async function readDraft() {
  await draftQueue;
  try {
    const draft = JSON.parse(await readFile(draftFile(), "utf8"));
    return typeof draft === "object" && draft !== null && !Array.isArray(draft) ? draft : {};
  } catch {
    return {};
  }
}
export function saveDraft(draft) {
  const work = draftQueue.then(async () => {
    if (draft === null) return rm(draftFile(), { force: true });
    await mkdir(path.dirname(draftFile()), { recursive: true });
    await writeFile(`${draftFile()}.tmp`, JSON.stringify(draft), "utf8");
    await rename(`${draftFile()}.tmp`, draftFile());
  });
  draftQueue = work.catch(() => void 0);
  return work;
}
/** 在资源管理器里选中刚存好的文件。 */
export function revealFile(file) {
  execFile("explorer.exe", [`/select,"${file}"`], { windowsVerbatimArguments: true }, () => void 0);
}
export const formatSize = (bytes) => bytes < 1024 ? `${bytes} 字节` : bytes < 1024 * 1024 ? `${(bytes / 1024).toFixed(1)} KB` : bytes < 1024 ** 3 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${(bytes / 1024 ** 3).toFixed(2)} GB`;
