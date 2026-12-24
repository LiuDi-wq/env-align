import { initialUiState, reduceUiState } from "./state.js";
import { createPanelRenderer } from "./renderers.js";

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const riskLabel = { low: "无偏差", medium: "一般偏差", high: "明显偏差", critical: "严重偏差" };
// 读不到的项目不能写成“无偏差”；只列出来、不参与比较的写“仅供参考”
function deviationOf(signal) {
  if (signal.unread) return { text: "没查到", tone: "none" };
  if (signal.informational) return { text: "仅供参考", tone: "none" };
  return { text: riskLabel[signal.risk] || String(signal.risk ?? ""), tone: signal.risk };
}
const overallLabel = (score, level) => (level === "low" && score > 0 ? "轻微偏差（仍未对齐）" : riskLabel[level] || level || "");
const scoreClass = (s) => s >= 71 ? "score-critical" : s >= 51 ? "score-high" : s >= 21 ? "score-medium" : "score-low";

// ── 检测信号占位表（13 行） ──
let DETECT_SIGNALS = [
  { id: "timezone", label: "时区" },
  { id: "language", label: "语言" },
  { id: "locale", label: "Locale" },
  { id: "consistency", label: "一致性" },
  { id: "fonts", label: "字体" },
  { id: "dns", label: "DNS" },
  { id: "base-url", label: "Base URL" },
  { id: "proxy-env", label: "代理环境" },
  { id: "win-region", label: "Windows 区域格式" },
  { id: "utc-offset", label: "UTC 偏移" },
  { id: "browser-policy", label: "浏览器策略" },
  { id: "ip-datacenter", label: "数据中心 IP" },
  { id: "ip-multi-source", label: "多源不一致" },
];

// 服务端 catalog 事件到达后替换硬编码回退表（服务端为唯一定义，评审候选 7）
function applySignalCatalog(signals) {
  if (Array.isArray(signals) && signals.length > 0) DETECT_SIGNALS = signals;
}

let uiState = initialUiState;
const dispatchUi = (action) => (uiState = reduceUiState(uiState, action));
let lastDetectResponse = null;
let lastAlignmentReportMarkdown = "";
let egressWatchTimer = 0;
let egressWatchMetadata = null;
let egressWatchBusy = false;
const NODE_CHECK_SITES = [
  { id: "ipinfo", name: "ipinfo.io", url: "https://ipinfo.io/", desc: "看看当前 IP 的大概位置、运营商等信息。是否显示 VPN/代理标记，取决于它的页面或套餐。" },
  { id: "scamalytics", name: "Scamalytics", url: "https://scamalytics.com/", desc: "看看这个网站给当前 IP 的 0～100 风险评分。这只是它自己的判断，不是事实结论。" },
  { id: "browserleaks", name: "BrowserLeaks（WebRTC）", url: "https://browserleaks.com/webrtc", desc: "在你当前浏览器里测 WebRTC、IP、DNS 有没有泄漏。只代表这次、这个浏览器的结果，不代表整台电脑或所有浏览器。" }
];
const NODE_CHECK_PROMPTS = {
  ipinfo: `请用大白话帮我看懂下面这份 ipinfo.io 的 IP 信息报告。我是普通用户，只想了解这个网络出口的大概情况。

请只根据我贴出的内容回答：
1. 报告明确写了哪些信息：IP、国家/地区、城市、运营商、ASN、hosting/代理/VPN 等。没写的就说“报告没提供”。
2. 判断它看起来像普通家庭或移动宽带、公司网络，还是机房/云主机/代理/VPN。如果报告没有网络类型或隐私字段，请明确说“不能判断”，不要猜。
3. 解释 IP 所在地只是大概位置，不一定是我真实的住址。
4. 区分“报告里的事实”和“你的推断”，不要编造，也不要承诺“干净”或“安全”。
5. 最后给 2～3 条普通用户能做的检查或隐私建议；不要教我怎么绕过网站风控或隐藏身份。

请按「结论 / 报告里明确写的 / 可以怎么理解 / 不能判断什么 / 建议」回答。报告里的个人信息不要完整重复，只讲理解和结论。

最后请另起一行写「一句话结论」，用 1～3 句大白话说清：从这份报告看，这个网络出口像什么类型、有没有看出明显的问题或迹象、对这个结论有多少把握、还缺什么信息没法判断。如果报告不足以判断，就直接写“根据这份报告还不能下结论”。不要写“绝对安全”“一定干净”这类话。

报告如下：
<把 ipinfo.io 页面上看到的文字或截图放在这里>`,
  scamalytics: `请用大白话解释下面这份 Scamalytics 的 IP 风险报告。我是不懂网络术语的普通用户。

请只根据报告内容：
1. 找出 IP 风险分数（0～100）、等级，以及报告里列出的代理、VPN、Tor、机房、黑名单等标记，原样解释清楚。
2. 用一句话说明这个分数大致代表什么；同时提醒我：这是 Scamalytics 自己的判断，不一定代表真实情况，更不是法律结论。
3. 分清报告里的事实和你的推断。没有提供分数或某项标记时，就写“报告没提供”，不要猜。
4. 不要因为我用 VPN 或共享网络就直接说我的电脑被黑或做了坏事；解释这些分数可能受共享 IP、机房、代理等影响。
5. 最后告诉我下一步可以检查什么，但不要教我怎么绕过风控。

请按「结论 / 分数和等级 / 报告里还写了什么 / 不能判断什么 / 建议」回答。报告里的个人信息不要完整重复。

最后请另起一行写「一句话结论」，用 1～3 句大白话说清：从这份报告看，这个网络出口像什么类型、有没有看出明显的问题或迹象、对这个结论有多少把握、还缺什么信息没法判断。如果报告不足以判断，就直接写“根据这份报告还不能下结论”。不要写“绝对安全”“一定干净”这类话。

报告如下：
<把 Scamalytics 页面的评分或报告文字放在这里>`,
  browserleaks: `请用大白话帮我看懂我从 browserleaks.com 复制的检测报告。这个网站有很多工具，我不是只测一个。请把我贴出的每个工具的结果都采录下来，不要只挑 WebRTC 或只挑看起来重要的；全部采录之后再做分析。

请注意并遵守：
1. 这个测试是在我当前用的浏览器里跑的，只能说明这个浏览器这一次的结果，不代表整台电脑或所有浏览器。
2. 先逐项采录：按「工具名 / 报告里的原始结果 / 正常、异常或无法判断」列出。我贴出的每个工具区块都要有一行，不要省略；空白、看不清或没结果也要写“报告没提供”，不能当成通过。私网地址或 mDNS 地址不要直接当作“公网 IP 泄漏”。
3. 采录完再看：有没有多个不同的公网 IP、DNS 泄漏或其他明显异常。有就解释可能意味着什么；没有明显异常就说“这份报告里没看到明显泄漏”，不要说“绝对安全”。
4. 如果我另外提供了目标出口 IP，请把它和报告里的地址比较；没提供就不要假设哪个 IP 才是正确的。
5. 不要编造报告没有的内容。不要教我怎么绕过风控或隐藏身份；可以给普通用户能做的隐私检查建议。

请按「结论 / 报告明确写了什么 / 逐项工具结果 / 有没有明显异常 / 不能判断什么 / 建议」回答。报告里的 IP、设备和位置信息不要完整重复，只讲结论。
最后请另起一行写「一句话结论」，用 1～3 句大白话说清：这个浏览器有没有看出明显的问题或泄漏、对这个结论有多少把握、还缺什么信息没法判断。如果报告不足以判断，就直接写“根据这份报告还不能下结论”。不要写“绝对安全”“一定干净”这类话。

报告如下：
<把 BrowserLeaks 页面上每个工具的文字或截图放在这里>`,
  combined: `请综合下面三份来自 ipinfo.io、Scamalytics 和 BrowserLeaks 的报告，用大白话告诉我这个网络出口整体看起来怎么样。先看我这次查的用途，再回答。只根据我贴出的报告回答，不要联网补资料，也不要凭记忆猜。

请按下面的顺序做：
1. ipinfo.io：逐项抄录报告里实际写出的 IP、国家/地区、城市、运营商、ASN、hosting/代理/VPN 等字段。报告没写就写“没提供”，不要猜 IP 所在地就是我的住址。
2. Scamalytics：记录 IP 风险分数（0～100）、等级，以及代理、VPN、Tor、机房、黑名单等标记。说明这只是该网站自己的判断，不是法律结论。
3. BrowserLeaks：这个网站有很多工具，请把我贴出的每个工具的结果都采录，不要只挑 WebRTC 或只挑看起来重要的。按「工具名 / 报告里的原始结果 / 正常、异常或无法判断」逐个列出工具；我贴出的每一个工具区块都不能省略。空白、看不清或没结果也要写“报告没提供”，不能当成通过。之后再看有没有多个不同的公网 IP、DNS 泄漏或其他异常；私网地址或 mDNS 地址不要直接当作公网 IP 泄漏。这个测试只代表当前浏览器这一次的结果，不代表整台电脑或所有浏览器。
4. 再交叉比较三份报告：互相矛盾、重复或缺了哪些信息要说出来。分清报告里的事实、你的推断、以及没查到的部分，不要编造“干净”或“绝对安全”。
5. 最后给我 3 条普通用户能做的隐私检查建议；不要教怎么绕过风控或隐藏身份。

最后请另起一行写「一句话结论」，用 1～3 句大白话说清：这个网络出口整体像什么类型、有没有看出明显的问题或泄漏、主要依据是什么、对这个结论有多少把握、还缺什么信息没法判断。如果报告不足以判断，就直接写“根据这些报告还不能下结论”。报告里的个人信息不要完整重复，只讲理解和结论。

报告如下：
<依次贴 ipinfo、Scamalytics、BrowserLeaks 的报告>`
};
const NODE_CHECK_IP_PRIORITY_PROMPT = `先说清一个前提：网站一般先看 IP 的区域、网络类型和信誉，再看时区、语言这些环境特征。IP 不行，环境特征对齐得再齐也不保证有用。“好 IP”没有统一标准，要看用途：是否和用途、地区匹配，是不是普通宽带或移动网络，有没有被标成机房、代理 VPN、Tor 或进入黑名单，风险分、共享和历史记录，IPv4/IPv6/DNS 是否一致，稳不稳定。请结合我的用途和下面的报告分析这些方面，分清报告事实和推断，缺数据就写“没查到”，不能只凭一家分数下“干净”或“安全”的结论。

`;
let nodeCheckPurpose = "";


// #89 渲染收敛：会话级 regions 缓存（首次成功即记忆，失败可重试）+ 用户手动地区选择跟踪。
// renderDetectResult 局部补丁时不再重拉 regions/status；用户选中的地区不被 loadStatus 覆盖。
let cachedRegions = null;
let userPickedRegion = null;
function trackRegionPick() {
  const sel = document.getElementById("regionSelect");
  if (sel) sel.addEventListener("change", () => { userPickedRegion = sel.value; });
}

// ── Toast ──
let toastTimer = 0;
/** 办成了用绿色（ok），提醒和没办成用橙色。 */
function showToast(msg, ok = false) {
  if (!ok) callWindow();
  const t = $("#toast"); t.textContent = msg; t.classList.toggle("ok", ok); t.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("show"), Math.max(2000, msg.length * 130)); // 字多就多留一会儿
}

// ── 按钮禁用 ──
function setButtonsDisabled(d) {
  ["btnOn", "btnPreview", "btnOff", "btnRecover", "btnRefresh", "btnFontsRemove", "btnFontsRestore", "regionSelect", "templateBox"].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.disabled = d;
  });
}

// ── 正在启动或还原：这时查不准，说明什么时候能查 ──
const BUSY_STATUS = "正在启动或还原，做完才能查";
const BUSY_MESSAGE = "正在启动或还原，现在还不能查。等这次操作做完、按钮重新亮起来就能查";
let busyTimer = 0;
let waitingBusy = false; // 查到“正在进行”后变灰的按钮，等做完要亮回来
function showBusy() {
  setButtonsDisabled(true);
  $("#statusDot").className = "status-dot off";
  $("#statusText").textContent = BUSY_STATUS;
  tellState("busy");
}
/** 后台没有接受这次操作：说明原因，再看一眼现在的状态。 */
async function showRefused(res) {
  const body = await res.json().catch(() => null);
  setButtonsDisabled(false);
  showToast(body?.message || `没有执行，请稍后再试（HTTP ${res.status}）`);
  loadStatus();
}

// ── 状态的中文说法 ──
const MODE_LABELS = { daily: "日常", standard: "“标准”", deep: "“深度”", custom: "自定义" };
const HEALTH_LABELS = { healthy: "正常", degraded: "部分浏览器策略没改成", recovery_required: "上次没做完，请点“继续恢复”" };
const statusLabel = (status) => `${status.mode === "daily" ? "没有开启，用的是日常设置" : `已开启：${status.target ? targetLabel(status.target) : MODE_LABELS[status.mode] || status.mode}`} · ${HEALTH_LABELS[status.health] || status.health || "未知"}${status.unfinished?.length ? `。还没还原好：${status.unfinished.join("、")}。这不正常，恢复后还不行请点“遇到问题？有想法？”反馈` : ""}`;
const ACTION_NAMES = { on: "启动", off: "还原", recover: "恢复" };
const actionName = () => ACTION_NAMES[uiState.lastFixAction] || "操作";
function stepName(event) {
  if (uiState.lastFixAction === "off") return `${event.name}（改过区域格式时，大约要一分钟，请不要关窗口）`;
  if (!event.target) return event.name;
  const deep = itemsOfTarget(event.target).includes("formats") ? "（大约要半分钟，请不要关窗口）" : "";
  return `启动${targetLabel(event.target)}，${REGION_LABELS[event.target.region] || event.target.region}${deep}`;
}
// ── 模板：自带的两个不能改。自己做的每个一个文件，在 templates 文件夹；顺序、默认和各个开关在 list.json ──
const BROWSER_LIMIT_TEXT = "浏览器策略只对 Chrome 和 Edge 生效。用 Firefox、Brave、360 等其他浏览器时，这项可能没对齐，网页通话仍可能暴露真实网络信息。";
const BROWSER_LIMIT_REASON = "原因：这套设置本来是给公司批量管理电脑用的，只对 Chrome 和 Edge 做过适配和实测。其他浏览器的做法不同，硬写可能不生效，也可能被浏览器或安全软件拦住。";
const ALIGN_CORE = new Set(["timezone", "environment", "browser", "formats"]);
const ITEMS = {
  timezone: { label: "系统时区", effect: "系统时区", steps: ["system_timezone"], plain: "改 Windows 的时钟所在地。改后右下角的时间会变成目标地区的时间，文件时间、日历提醒也会跟着变。这一项影响最大，怕耽误日程就别勾。" },
  environment: { label: "环境变量", effect: "TZ、LANG、LC_ALL 环境变量", steps: ["environment"], plain: "改三条平时看不见的设置，有些软件靠它们判断时间和语言。改后桌面上看不出变化，但新打开的命令行、编程工具可能换成目标地区的语言和时间。" },
  browser: { label: "浏览器策略", effect: "Chrome 和 Edge 的语言与 WebRTC 策略", steps: ["browser_policies"], plain: `改 Chrome 和 Edge 的首选语言，以及网页通话的联网方式。改后要重启浏览器；网页可能变成外语，设置里可能显示“由贵单位管理”，网页视频通话可能受影响。${BROWSER_LIMIT_TEXT}${BROWSER_LIMIT_REASON}` },
  languages: { label: "语言列表", effect: "在语言列表末尾加上目标语言（中文和中文输入法会保留）", steps: ["user_languages"], plain: "在 Windows 语言列表的最后加一种目标地区的语言。中文还排在第一，中文输入法也保留；切换输入法时，可能会多出一个外语键盘。" },
  only_language: { label: "只留目标语言", effect: "Windows 语言列表只留目标语言（开启期间可能打不了中文，还原后会回来）", steps: ["user_languages"], plain: "在上一项的基础上，把中文和其他语言都从列表里去掉。开启期间可能打不了中文；点“还原日常配置”后，语言和输入法都会回来。“深度”模板勾了这一项，想留中文就别勾。" },
    formats: { label: "区域格式", effect: "Windows 区域名称、区域格式和国家/地区", steps: ["locale_name", "user_culture"], plain: "改日期、时间、数字和货币的写法，以及“国家或地区”。改后 Excel 等软件里的日期、货币写法可能会变。切换区域格式时通常要多等几秒，最多约 20 秒。" },
};
const BUILT_IN = { standard: ["timezone", "environment", "browser"], deep: Object.keys(ITEMS) };
const sameItems = (a, b) => a.length === b.length && a.every(x => b.includes(x));
const itemsOfTarget = (target) => BUILT_IN[target.mode] || Object.keys(ITEMS).filter(id => (id !== "only_language" || target.onlyLanguage === true) && ITEMS[id].steps.every(step => (target.steps || []).includes(step)));
// “只留目标语言”已经包含“语言列表”，不重复列
const shownItems = (items) => items.filter(id => id !== "languages" || !items.includes("only_language"));
const itemNames = (items) => shownItems(items).map(id => ITEMS[id].label).join("、");
function targetLabel(target) {
  if (target.mode !== "custom") return MODE_LABELS[target.mode] || target.mode;
  const items = itemsOfTarget(target);
  const saved = book.templates.find(t => sameItems(t.items, items));
  return saved ? `“${saved.name}”` : `自定义（${itemNames(items)}）`;
}
let book = { templates: [], order: ["standard", "deep"], defaultId: "standard", region: "auto", guideSeen: true, trayTipSeen: false };
let selectedId = "standard";
let activeTarget = null;
function templateOf(id) {
  if (BUILT_IN[id]) return { id, name: id === "standard" ? "标准" : "深度", items: BUILT_IN[id], builtIn: true };
  const own = book.templates.find(t => `user:${t.name}` === id);
  return own && { id, name: own.name, items: own.items, builtIn: false };
}
const selectedTemplate = () => templateOf(selectedId) || templateOf("standard");
const checkedItems = () => selectedTemplate().items;
const levelOf = (items) => Object.keys(BUILT_IN).find(k => sameItems(BUILT_IN[k], items)) || "custom";
function renderTemplates() {
  const list = document.getElementById("templateList");
  if (!list) return;
  const make = (tag, text, className) => { const el = document.createElement(tag); if (text) el.textContent = text; if (className) el.className = className; return el; };
  const active = activeTarget && book.order.find(id => sameItems(templateOf(id).items, itemsOfTarget(activeTarget)));
  const focused = list.contains(document.activeElement);
  list.replaceChildren(...book.order.map(id => {
    const t = templateOf(id);
    const row = make("label", "", "template-row");
    const radio = make("input");
    radio.type = "radio"; radio.name = "template"; radio.value = id; radio.checked = id === selectedTemplate().id;
    radio.addEventListener("change", () => { selectedId = id; renderTemplates(); });
    const text = make("span");
    text.append(make("b", t.name));
    if (t.builtIn) text.append(make("em", "自带"));
    if (id === book.defaultId) text.append(make("em", "默认", "is-default"));
    if (id === active) text.append(make("em", "正在使用", "is-active"));
    text.append(make("small", `改：${itemNames(t.items)}`));
    row.append(radio, text, helpButton(`template:${id}`));
    return row;
  }));
  if (focused) list.querySelector("input:checked")?.focus();
  syncHelp();
  const t = selectedTemplate();
  const at = book.order.indexOf(t.id);
  const set = (id, props) => Object.assign(document.getElementById(id), props);
  set("btnTemplateEdit", { hidden: t.builtIn });
  set("btnTemplateDelete", { hidden: t.builtIn });
  set("btnTemplateDefault", { disabled: t.id === book.defaultId });
  set("btnTemplateUp", { disabled: at <= 0 });
  set("btnTemplateDown", { disabled: at >= book.order.length - 1 });
}
async function loadTemplates() {
  try {
    book = await readJson("/api/templates");
    selectedId = book.defaultId;
    showBackgroundSwitch();
    if (book.broken) showToast("有模板文件坏了，读不出来。坏的已另存，其他模板不受影响");
    renderTemplates();
    loadStatus({ keepHint: true });
    if (!book.guideSeen) showGuide();
  } catch (err) { showToast(`模板读不出来：${err.message}`); }
}
/** 改模板。成功返回空字符串，不成功返回原因。 */
async function changeTemplates(params, nextId) {
  try {
    const res = await fetch(`/api/templates?${new URLSearchParams(params)}`, { method: "POST" });
    const body = await res.json().catch(() => null);
    if (!res.ok || body === null) return body?.message || `HTTP ${res.status}`;
    book = body;
  } catch (err) { return err.message; }
  if (nextId) selectedId = nextId;
  if (!templateOf(selectedId)) selectedId = book.defaultId;
  renderTemplates();
  return "";
}
function itemPicker(items) {
  const box = document.createElement("div");
  box.className = "item-list";
  const hint = document.createElement("p");
  hint.className = "item-hint";
  hint.textContent = "至少勾一项就能用，每一项都能用“还原日常配置”改回来。想对齐，下面带“想对齐就勾上”的 4 项要一起勾：系统时区、环境变量、浏览器策略、区域格式。漏了它们，检测结果容易显示“没对齐”；其他项目可选。";
  box.append(hint);
  const checks = {};
  for (const [id, item] of Object.entries(ITEMS)) {
    const row = document.createElement("label");
    if (id === "only_language") row.className = "sub-item";
    const check = checks[id] = document.createElement("input");
    check.type = "checkbox"; check.value = id; check.checked = items.includes(id);
    const text = document.createElement("span"), name = document.createElement("b"), plain = document.createElement("small");
    name.textContent = item.label;
    if (ALIGN_CORE.has(id)) { const tag = document.createElement("em"); tag.className = "align-required"; tag.textContent = "想对齐就勾上"; name.append(" ", tag); }
    plain.textContent = item.plain;
    text.append(name, plain); row.append(check, text); box.append(row);
  }
  checks.only_language.addEventListener("change", () => { if (checks.only_language.checked) checks.languages.checked = true; });
  checks.languages.addEventListener("change", () => { if (!checks.languages.checked) checks.only_language.checked = false; });
  return { box, picked: () => Object.keys(ITEMS).filter(id => checks[id].checked) };
}
async function editTemplate(base, isNew) {
  let next = 1;
  while (book.templates.some(t => t.name === `模板${next}`)) next += 1;
  let name = isNew ? `模板${next}` : base.name;
  let items = base.items;
  let problem = "";
  for (;;) {
    const picker = itemPicker(items);
    const answer = await askChoice({
      title: isNew ? `以“${base.name}”为蓝本新建模板` : `修改模板“${base.name}”`,
      warnings: problem ? [problem] : [],
      lines: [isNew ? "先起个名字，再改勾选。原来的模板不变。" : "可以改名字，也可以改勾选。"],
      input: name, inputLabel: "模板名字", content: picker.box,
      choices: [{ label: "取消", value: "cancel" }, { label: "保存", value: "ok", primary: true }],
    });
    if (answer === null) return;
    name = answer; items = picker.picked();
    problem = await changeTemplates({ action: "save", id: isNew ? "" : base.id, name, items: items.join(",") }, `user:${name}`);
    if (!problem) break;
  }
  showToast(`模板“${name}”存好了，点“启动”才生效`, true);
}
async function deleteTemplate() {
  const old = selectedTemplate();
  if (old.builtIn) return;
  const choice = await askChoice({ title: `删除模板“${old.name}”？`, lines: [`它包含：${itemNames(old.items)}。`, "只删这个模板，不会改动电脑设置。删了找不回来。"], choices: [{ label: "取消", value: "cancel", primary: true }, { label: "删除", value: "ok" }] });
  if (choice !== "ok") return;
  const problem = await changeTemplates({ action: "delete", id: old.id }, book.defaultId);
  showToast(problem ? `没有删成：${problem}` : `已删除模板“${old.name}”`, !problem);
}
async function templateAction(action, done) {
  const t = selectedTemplate();
  const problem = await changeTemplates({ action, id: t.id });
  if (problem) showToast(`没有改成：${problem}`);
  else if (done) showToast(done(t), true);
}

// 界面上说按钮名，不说命令
const plainAdvice = (text) => String(text).replace("本地先 `envalign persist on`", "本地先点“启动”").replace(/运行 `envalign persist on` ?/g, "点“启动”").replace(/重跑 `envalign check`/g, "点“重新检测”").replace("envalign 不改", "本工具不改");

// ── 对齐流卡片 ──
function ensureFixCard() {
  const card = $("#fixCard");
  card.classList.add("visible");
  $("#fixTitle").textContent = `正在${actionName()}…`;
  $("#fixTitle").style.color = "";
  $("#stepList").innerHTML = "";
  $("#sumBar").style.display = "none";
  $("#sumBar").innerHTML = "";
  const hint = $("#browserHint");
  hint.classList.remove("visible", "strong");
  hint.textContent = "";
}

function addStepRow(event) {
  const list = $("#stepList");
  const changeHtml = event.oldValue !== undefined
    ? `<div class="step-change">${esc(event.oldValue)} → <b>${esc(event.newValue)}</b></div>`
    : "";
  const rollbackClass = event.rollback ? " rollback" : "";
  list.insertAdjacentHTML("beforeend", `
    <div class="step-row" id="step-${esc(event.stepId)}">
      <div class="step-circle running${rollbackClass}" id="circle-${esc(event.stepId)}">…</div>
      <div class="step-body">
        <div class="step-name">${esc(stepName(event))}</div>
        ${changeHtml}
      </div>
    </div>`);
  // 几秒还没做完才说，很快做完的不打扰
  const row = list.lastElementChild;
}

function updateStep(stepId, status, rollback, error) {
  const circle = document.getElementById(`circle-${stepId}`);
  const row = document.getElementById(`step-${stepId}`);
  if (!circle || !row) return;

  const isRollback = rollback || circle.classList.contains("rollback");
  circle.classList.remove("running");

  if (status === "ok") {
    circle.className = `step-circle ok${isRollback ? " rollback" : ""}`;
    circle.textContent = "✓";
    const badge = document.createElement("span");
    badge.className = `step-badge ${isRollback ? "badge-rollback" : "badge-ok"}`;
    badge.textContent = isRollback ? "已回滚" : "成功";
    const body = row.querySelector(".step-body");
    body.appendChild(badge);
  } else {
    circle.className = "step-circle fail";
    circle.textContent = "✗";
    const badge = document.createElement("span");
    badge.className = "step-badge badge-fail";
    badge.textContent = "失败";
    const body = row.querySelector(".step-body");
    body.appendChild(badge);
    if (error) {
      const errBox = document.createElement("div");
      errBox.className = "err-box";
      errBox.textContent = error;
      body.appendChild(errBox);
    }
  }
}

function showSummary(event) {
  const actionBefore = uiState.lastFixAction;
  const bar = $("#sumBar");
  // 只有一步而且成功时，标题已经说清楚，不再重复
  bar.style.display = event.fail > 0 || event.rolledBack || event.degraded?.length > 0 || event.ok > 1 ? "flex" : "none";
  let html = `<span class="count sum-ok">${event.ok} 成功</span>`;
  if (event.fail > 0) html += `<span class="count sum-fail">${event.fail} 失败</span>`;
  if (event.rolledBack) html += `<span class="count sum-rollback">已退回</span>`;
  if (event.degraded && event.degraded.length > 0) html += `<span class="count sum-degraded">${event.degraded.length} 项没改成</span>`;
  bar.innerHTML = html;

  const title = $("#fixTitle");
  if (event.fatal) {
    title.textContent = `${actionName()}没有完成，请看下面的说明`;
    title.style.color = "var(--red)";
  } else if (event.rolledBack) {
    title.textContent = "启动失败，设置已退回。请先点“继续恢复”，再重新启动";
    title.style.color = "var(--orange)";
  } else if (event.degraded && event.degraded.length > 0) {
    title.textContent = `${actionName()}完成，但有些浏览器策略没改成`;
    title.style.color = "var(--orange)";
  } else {
    title.textContent = uiState.lastFixAction === "on" ? "启动完成，可以关掉窗口了。设置一直有效，直到点“还原日常配置”" : `${actionName()}完成，可以关掉窗口了`;
    title.style.color = "var(--green)";
  }

  setButtonsDisabled(false);
  if (event.fail > 0 || event.fatal || event.rolledBack || event.degraded?.length > 0) callWindow();
  fromTray = false;

  // 浏览器策略生效提示：on 流写入策略后显示；off 后消失（ADR-0003）
  const hint = $("#browserHint");
  if (uiState.lastFixAction === "off") {
    hint.classList.remove("visible", "strong");
    hint.textContent = "";
  } else if (uiState.lastFixAction === "on" && uiState.pendingBrowserHint !== null && !event.fatal) {
    const running = uiState.pendingBrowserHint;
    hint.classList.add("visible");
    if (running.length > 0) {
      // 浏览器运行中：加强显示，新策略不会立即生效
      hint.classList.add("strong");
      const names = running.map(b => b === "chrome" ? "Chrome" : "Edge").join("、");
      hint.textContent = `浏览器策略改好了。${names} 还开着，重启浏览器后生效`;
    } else {
      hint.classList.remove("strong");
      hint.textContent = "浏览器策略改好了，重启浏览器后生效";
    }
  }
  dispatchUi({ type: "fix-complete" });

  // 切换完成后的自动复测由 handleEvent 的 summary 分支发起。
  loadStatus({ keepHint: true });
  dispatchUi({ type: "fix-synced" });
  const nodeCta = document.getElementById("nodeCheckSuccess");
  if (nodeCta) nodeCta.hidden = !(actionBefore === "on" && event.fail === 0 && !event.fatal && !event.rolledBack && !(event.degraded?.length > 0));
  if (event.fail === 0 && lastDetectResponse && !document.getElementById("staleNote")) {
    document.getElementById("detectResult")?.insertAdjacentHTML("beforebegin", `<p class="effect-note" id="staleNote">设置已经变了，下面是之前的检测结果。要更新请点“重新检测”。</p>`);
  }
}

function showScoreDelta(before, after) {
  const bar = $("#sumBar");
  bar.insertAdjacentHTML("beforeend",
    `<span class="score-delta">${before} → ${after}</span>`);
}

// ── 最近操作 ──
const historyActionLabel = { "persist-recover": "继续恢复", "persist-on": "启动", "persist-off": "还原日常配置", "check": "重新检测", "font-remove": "移除中文字体", "font-restore": "还原中文字体" };

function renderHistoryRow(entry) {
  const time = new Date(entry.timestamp);
  const timeStr = isNaN(time)
    ? esc(entry.timestamp)
    : time.toLocaleString("zh-CN", { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
  const label = historyActionLabel[entry.action] || esc(entry.action);
  const counts = entry.counts;
  let result, cls = "";
  if (entry.action === "check") {
    result = `评分 ${entry.score ?? "-"}`;
  } else if (entry.action === "font-remove" || entry.action === "font-restore") {
    result = "已记录";
  } else if (entry.outcome === "recovery_required") {
    result = "需恢复"; cls = "fail";
  } else if (entry.outcome === "compensated") {
    result = "已回滚"; cls = "fail";
  } else if (entry.outcome === "noop") {
    result = "无变化"; cls = "ok";
  } else if (entry.outcome === "failed") {
    result = counts ? `${counts.ok} 成功 · ${counts.fail} 失败` : "失败"; cls = "fail";
  } else if (entry.outcome === "degraded") {
    result = counts ? `${counts.ok} 成功 · 降级 ${counts.fail} 项` : "降级完成"; cls = "ok";
  } else {
    result = counts ? `${counts.ok} 成功` : "成功"; cls = "ok";
  }
  return `<div class="history-row"><span class="history-time">${timeStr}</span><span class="history-action">${label}</span><span class="history-result ${cls}">${esc(result)}</span></div>`;
}

async function loadHistory() {
  try {
    const res = await fetch("/api/history");
    if (!res.ok) return;
    const entries = await res.json();
    $("#historyList").innerHTML = entries.length
      ? entries.map(renderHistoryRow).join("")
      : `<div class="history-empty">暂无操作记录</div>`;
  } catch { /* 面板为辅助功能，失败不阻断 */ }
}

let scrollToResultOnce = false;
const panelRenderer = createPanelRenderer({
  select: $,
  deviationOf,
  onDetectDone: (response) => { const shouldScroll = scrollToResultOnce; scrollToResultOnce = false; renderDetectResult(response, shouldScroll); },
  onFontRefresh: loadFontsStatus,
});

// ── 事件处理 ──
// ── 字体对齐流（ADR-0013）──
async function loadFontsStatus() {
  try {
    const res = await fetch("/api/fonts/status");
    if (!res.ok) return;
    const s = await res.json();
    panelRenderer.showFontsStatus(s);
  } catch {}
}
async function fontsRestore() {
  try {
    const res = await fetch("/api/fonts/restore", { method: "POST" });
    if (res.status === 409) { showToast("正在启动或还原，做完再点"); return; }
    if (!res.ok) { showToast("字体操作启动失败（HTTP " + res.status + "）"); }
  } catch { showToast("无法连接本地服务"); }
}
// ── 进度条：做完一步填一截，数字都来自后台真做完的步骤 ──
let progress = null;
function startProgress() {
  clearInterval(progress?.timer);
  progress = { since: Date.now(), limit: 30, text: "正在备份和检查现在的设置", percent: 0, timer: setInterval(paintProgress, 1000) };
  $("#progressBox").hidden = false;
  $("#scanResult").hidden = true;
  paintProgress();
}
function updateProgress(event) {
  if (!progress) startProgress();
  progress.since = Date.now();
  progress.limit = event.wait ? event.wait + 20 : 20;
  // 开头的备份算一截，后面每个项目一截
  const total = event.steps.length + 1;
  const done = event.steps.filter(s => !["planned", "applying", "compensating"].includes(s.phase)).length + 1;
  progress.percent = Math.round(done / total * 100);
  const active = event.steps.find(s => s.phase === "applying" || s.phase === "compensating");
  if (event.wait) progress.text = `没有卡住，正在等 Windows 自己写完（最多约 ${event.wait} 秒，通常几秒就好）`;
  else if (active?.phase === "compensating" && event.kind === "protect") progress.text = `没有全部改成，正在改回原来的样子：${active.name}`;
  else if (active) progress.text = `正在${event.kind === "protect" ? "改" : "还原"}：${active.name}`;
  else progress.text = "这一步做完了，准备下一步";
  if (total > 1) progress.text += `（做完 ${done} 截，共 ${total} 截）`;
  paintProgress();
}
function paintProgress() {
  const seconds = Math.floor((Date.now() - progress.since) / 1000);
  $("#progressFill").style.width = `${progress.percent}%`;
  $("#progressTube").setAttribute("aria-valuenow", progress.percent);
  $("#progressText").textContent = `${progress.text}${seconds >= 3 ? `，已经 ${seconds} 秒` : ""}`;
  const stuck = $("#progressStuck");
  stuck.hidden = seconds <= progress.limit;
  const text = !sseOpen ? "和后台断开了，看不到进度。请关掉软件再打开；要是看到“继续恢复”，点它就能接着做完。"
    : seconds > 180 ? "三分钟没动，应该是卡住了。点右上角的 ×，选“仍然关闭”，再打开软件，点“继续恢复”，就能接着做完。想反馈的话，先点最上面的“遇到问题？有想法？”。"
    : "这一步比平时久，请先别关。一条命令最多等 1 分钟，超过了会自己停下，并改回原来的样子。";
  if (stuck.hidden) return;
  if (stuck.textContent !== text) stuck.textContent = text;
  // 一卡住就自动扫描一次，查查原因
  if (!progress.scanned) { progress.scanned = true; scanProblem(); }
}
async function scanProblem() {
  const box = $("#scanResult");
  box.hidden = false;
  box.textContent = "正在查原因…";
  try {
    const res = await fetch("/api/diagnostics/scan", { method: "POST" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const { problems } = await res.json();
    box.textContent = problems.length ? problems.map(p => `查到的原因：${p.cause}。\n怎么办：${p.fix}。`).join("\n") : "自动查了一遍，没查出原因。可以点最上面的“遇到问题？有想法？”告诉我们。";
  } catch { box.textContent = "没查成。可以点最上面的“遇到问题？有想法？”告诉我们。"; }
}
/** 还原以后再查一遍：还有没还原好的，就是出毛病了，马上弹窗。 */
async function remindUnfinished(action) {
  let status;
  try { status = await readJson("/api/status"); } catch { return; }
  if (!status.unfinished?.length || book.remindOff) return;
  const left = status.unfinished.join("、"), check = makeRemindCheck();
  const choice = await askChoice({
    title: "还有没还原好的，这是软件出了毛病",
    warnings: [`这些还没还原好：${left}。`],
    lines: ["先点“继续恢复”，它会接着还原。", "还不行就重启电脑再试一次，也请点“反馈问题”告诉我们。原来的设置有备份，没有丢。"],
    content: check.label,
    choices: [{ label: "先不管", value: "later" }, { label: "反馈问题", value: "report" }, { label: "继续恢复", value: "recover", primary: true }],
  });
  await check.done();
  if (choice === "recover") persistRecover();
  if (choice === "report") {
    // 先替他写上两句，他可以改
    await loadDraft();
    problemIsIdea = false;
    problemNote.did ||= action === "off" ? "点了“还原日常配置”" : "点了“继续恢复”";
    problemNote.saw ||= `提示这些还没还原好：${left}`;
    problemNote.expected ||= "全部还原好";
    reportProblem();
  }
}
function finishProgress(event) {
  if (!progress) return;
  clearInterval(progress.timer);
  progress = null;
  $("#progressStuck").hidden = true;
  const good = event.fail === 0 && !event.fatal && !event.rolledBack;
  if (good) { $("#progressFill").style.width = "100%"; $("#progressTube").setAttribute("aria-valuenow", 100); }
  $("#progressText").textContent = good ? "全部做完了" : "停在这里，没有全部做完";
  if (good) $("#scanResult").hidden = true; else scanProblem();
}
function handleEvent(event) {
  if (event.type === "fonts-done") { panelRenderer.showFontsEvent(event); return; }
  if (event.stepId === "fonts") { panelRenderer.showFontsEvent(event); return; }
  if (event.type === "step-start") {
    if (!uiState.fixActive) {
      ensureFixCard();
      dispatchUi({ type: "fix-start" });
    }
    addStepRow(event);
    startProgress();
  }
  else if (event.type === "progress") {
    // 网页中途重新打开过：把进度卡片补出来
    if (!uiState.fixActive) { ensureFixCard(); dispatchUi({ type: "fix-start" }); }
    updateProgress(event);
  }
  else if (event.type === "step-ok") { updateStep(event.stepId, "ok", event.rollback); }
  else if (event.type === "step-fail") { updateStep(event.stepId, "fail", event.rollback, event.error); }
  else if (event.type === "summary") {
    const action = uiState.lastFixAction;
    finishProgress(event);
    showSummary(event);
    if (action === "off" || action === "recover") remindUnfinished(action);
    loadHistory();
    // 切换成功（包括部分降级的成功）后自动重新检测；失败/回滚不用测。
    if (event.fail === 0 && !event.fatal && !event.rolledBack) scheduleAutoCheck();
  }
  else if (event.type === "catalog") { applySignalCatalog(event.signals); }
  else if (event.type === "browser-hint") { dispatchUi({ type: "browser-hint", running: event.running }); }
  else if (event.type === "recheck") { showScoreDelta(event.before, event.after); }
  else if (event.type === "detect-start") { panelRenderer.showDetectStart(DETECT_SIGNALS); }
  else if (event.type === "detect-ok") { panelRenderer.showDetectSignal(event.signal); }
  else if (event.type === "detect-done") {
    lastDetectResponse = event.response;
    const reportPanel = document.getElementById("reportPanel");
    if (reportPanel) reportPanel.hidden = true;
    panelRenderer.showDetectDone(event.response);
    loadHistory();
    // fix 完成后的自动复测刷新状态点/模式/恢复提示（纯检测周期不产生 refetch）
    if (uiState.lastFixAction !== null) {
      loadStatus();
      dispatchUi({ type: "fix-synced" });
    }
  }
  else if (event.type === "detect-error") {
    scrollToResultOnce = false;
    document.getElementById("detectCard").classList.remove("visible");
    showToast(`检测没有完成：${event.error}`);
  }
  else if (event.type === "detect-cancelled") {
    document.getElementById("detectCard").classList.remove("visible");
    scrollToResultOnce = false;
  }
  else if (event.type === "phase") {
    // 阶段提示（如 IP 情报获取中）
    if (!document.getElementById("detectCard").classList.contains("visible")) {
      panelRenderer.showDetectStart(DETECT_SIGNALS);
    }
  }
}

// ── SSE 连接 ──
const evtSource = new EventSource("/api/events");
let sseOpen = false;
let pendingStart = false;
let sseFailures = 0;
evtSource.onopen = () => {
  sseOpen = true;
  sseFailures = 0;
  // SSE 就绪前发起的检测请求补发，避免事件丢失导致界面停在"检测进行中…"
  if (pendingStart) { pendingStart = false; startCheck(); }
};
evtSource.onmessage = (e) => {
  try { handleEvent(JSON.parse(e.data)); } catch (err) { console.error("事件处理错误:", err); }
};
evtSource.onerror = () => {
  sseOpen = false;
  sseFailures += 1;
  // 连续失败：服务不可达或会话失效。EventSource 仍会重连，成功后自动清除提示并补发检测。
  if (sseFailures === 3) {
    const loadingText = document.querySelector("#content .loading p");
    const message = "无法连接本地服务或会话已失效，请关闭后重新打开应用";
    if (loadingText) loadingText.textContent = message;
    else showToast(message);
  }
};

// ── 界面出的错先记着，导出诊断包时一起放进去 ──
const pageErrors = [];
const notePageError = (text) => { pageErrors.push(`${new Date().toISOString()} ${text}`); if (pageErrors.length > 50) pageErrors.shift(); };
window.addEventListener("error", (e) => notePageError(e.error?.stack || e.message));
window.addEventListener("unhandledrejection", (e) => notePageError(e.reason?.stack || String(e.reason)));

// ── 确认窗口 ──（文字一律用 textContent，不拼 HTML）
function askChoice({ title, lines = [], warnings = [], choices, input, inputLabel, content, table }) {
  closeHelp();
  callWindow();
  return new Promise((resolve) => {
    const dialog = document.createElement("dialog");
    dialog.className = "choice-dialog";
    const add = (tag, text, className) => {
      const el = document.createElement(tag);
      el.textContent = text;
      if (className) el.className = className;
      dialog.appendChild(el);
    };
    add("h3", title);
    for (const w of warnings) add("p", `注意：${w}`, "choice-warning");
    for (const l of lines) add("p", l);
    if (table) {
      const el = document.createElement("table");
      el.className = "preview-table";
      const addRow = (parent, tag, cells) => {
        const tr = parent.insertRow();
        for (const cell of cells) {
          const td = document.createElement(tag);
          for (const text of [].concat(cell)) { const line = document.createElement("div"); line.textContent = text; td.appendChild(line); }
          tr.appendChild(td);
        }
      };
      addRow(el.createTHead(), "th", table.head);
      const tbody = el.createTBody();
      for (const cells of table.rows) addRow(tbody, "td", cells);
      dialog.appendChild(el);
    }
    let field = null;
    if (input !== undefined) {
      field = document.createElement("input");
      field.type = "text";
      field.maxLength = 30;
      field.value = input;
      field.className = "choice-input";
      field.setAttribute("aria-label", inputLabel || title);
      field.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); dialog.close("ok"); } });
      dialog.appendChild(field);
    }
    if (content) dialog.appendChild(content);
    const row = document.createElement("div");
    row.className = "choice-actions";
    for (const c of choices) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = `btn ${c.primary ? "btn-refresh" : "btn-off"}`;
      b.textContent = c.label;
      b.addEventListener("click", () => dialog.close(c.value));
      row.appendChild(b);
    }
    dialog.appendChild(row);
    dialog.returnValue = "cancel";
    dialog.addEventListener("cancel", () => { dialog.returnValue = "cancel"; });
    dialog.addEventListener("close", () => { const v = dialog.returnValue || "cancel"; dialog.remove(); resolve(field === null ? v : v === "ok" ? field.value.trim() : null); });
    document.body.appendChild(dialog);
    dialog.showModal();
    field?.select();
    dialog.scrollTop = 0;
  });
}
async function readJson(path) {
  const res = await fetch(path);
  const body = await res.json().catch(() => null);
  if (!res.ok || body === null) throw new Error(body?.message || body?.error || `HTTP ${res.status}`);
  return body;
}
const TIMEZONE_EFFECT = "时区改了以后，文件显示的时间和新的工作记录都会跟着变。";
const CHANGE_LABELS = { environment: "环境变量", system_timezone: "系统时区", browser_policies: "浏览器策略", locale_name: "区域名称", user_languages: "语言和输入法", user_culture: "区域格式" };
const orUnset = (v) => (v === null || v === undefined || v === "" ? "（未设置）" : v);

// ── 遇到问题：先填空，再看诊断包里有什么，点了才存到桌面 ──
const IDEA_FIELDS = [
  ["want", "想要什么", "例如：想让它开机就自动打开"],
  ["why", "现在哪里不方便", "例如：每次都要自己点开"],
  ["how", "希望怎么用", "例如：界面上加一个开关"],
];
const PROBLEM_FIELDS = [
  ["did", "做了什么", "例如：选了“深度”，点了“启动”"],
  ["saw", "看到什么", "例如：进度停住不动。弹出的文字请照抄"],
  ["expected", "本来期待什么", "例如：应该显示“已开启”"],
  ["when", "什么时候出现", "例如：今天下午三点，每次都这样"],
];
let problemNote = {};
let problemIsIdea = false;
/** 写的字隔一小会儿存一次，关掉软件再打开还在。 */
let draftTimer = null;
let draftLoaded = false;
async function loadDraft() {
  if (draftLoaded) return;
  try {
    const draft = await readJson("/api/diagnostics/draft");
    for (const [key] of [...PROBLEM_FIELDS, ...IDEA_FIELDS]) if (typeof draft.note?.[key] === "string") problemNote[key] = draft.note[key];
    problemIsIdea = draft.idea === true;
    draftLoaded = true;
  } catch {}
}
function keepDraft() {
  clearTimeout(draftTimer);
  draftTimer = setTimeout(() => {
    fetch("/api/diagnostics/draft", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ note: problemNote, idea: problemIsIdea }) }).catch(() => {});
  }, 400);
}
/** 写多少，格子就长多高，不用在小框里来回滚。 */
function growBox(box) {
  box.style.height = "auto";
  box.style.height = `${box.scrollHeight + 4}px`;
}
const problemText = () => (problemIsIdea ? IDEA_FIELDS : PROBLEM_FIELDS).map(([key, label]) => `【${label}】\n${problemNote[key]?.trim() || "（没填）"}`).join("\n\n");
async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { }
  const box = document.createElement("textarea");
  box.value = text;
  (document.querySelector("dialog[open]") || document.body).appendChild(box);
  box.select();
  const copied = document.execCommand("copy");
  box.remove();
  return copied;
}
function makeButton(label, onClick) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "btn btn-off btn-small";
  button.textContent = label;
  button.addEventListener("click", () => onClick(button));
  return button;
}
const copyProblem = (text) => makeButton("复制说明", async (button) => { button.textContent = await copyText(text ?? problemText()) ? "已复制" : "没复制成，请自己选中文字复制"; });
function issueAiPrompt() {
  return `请把下面这段反馈整理成一条 GitHub issue，给我一个简短的中文标题和可以直接粘贴的正文。正文按“做了什么 / 看到什么 / 本来期待什么 / 什么时候出现 / 环境和版本”来写；能写复现步骤就写，缺少的信息就标出来并向我提问，不要编造我没填的内容。我要把正文发到公开的 GitHub issue，请先帮我删掉或打码密码、Cookie、令牌、邮箱、IP、姓名、电脑名等隐私；不要建议我贴未检查的诊断包、私钥或令牌。最后告诉我：去 github.com/LiuDi-wq/env-align/issues 点 New issue，选哪个模板，标题和正文分别贴在哪里。\n\n${problemText()}`;
}
const SCREENSHOT_TIP = "最好附一张截图：按 Win + Shift + S 自己截，再回到这里按 Ctrl + V 就能贴进来。软件不会替你截图。";
/** 附件：什么格式都收。[{ name, file }] */
let problemFiles = [];
const sizeText = (bytes) => bytes < 1024 ? `${bytes} 字节` : bytes < 1024 ** 2 ? `${(bytes / 1024).toFixed(1)} KB` : bytes < 1024 ** 3 ? `${(bytes / 1024 ** 2).toFixed(1)} MB` : `${(bytes / 1024 ** 3).toFixed(2)} GB`;
function drawFiles(box) {
  box.replaceChildren();
  const picker = document.createElement("input");
  picker.type = "file";
  picker.multiple = true;
  picker.hidden = true;
  const add = (files) => { for (const file of files) problemFiles.push({ name: file.name, file }); drawFiles(box); };
  picker.addEventListener("change", () => add(picker.files));
  box.append(picker, makeButton("添加文件", () => picker.click()));
  const hint = document.createElement("p");
  hint.textContent = "图片、视频、录音、PDF、Word、Excel、压缩包……什么格式都行，加起来不超过 2 GB。";
  box.appendChild(hint);
  for (const item of problemFiles) {
    const row = document.createElement("div");
    row.className = "problem-file";
    const name = document.createElement("span");
    name.textContent = `${item.name}（${sizeText(item.file.size)}）`;
    row.append(name, makeButton("移除", () => { problemFiles = problemFiles.filter((other) => other !== item); drawFiles(box); }));
    box.appendChild(row);
  }
}
/** 截图没有名字，按时间起一个。 */
function pasteFiles(event, box) {
  const files = [...event.clipboardData?.files ?? []];
  if (files.length === 0) return;
  event.preventDefault();
  for (const file of files) {
    const now = new Date(), two = (n) => String(n).padStart(2, "0");
    problemFiles.push({ name: file.name && file.name !== "image.png" ? file.name : `截图_${two(now.getHours())}${two(now.getMinutes())}${two(now.getSeconds())}.png`, file });
  }
  drawFiles(box);
}
async function sendAttachments(pack) {
  for (const [index, item] of problemFiles.entries()) {
    showToast(`正在放附件 ${index + 1} / ${problemFiles.length}：${item.name}`, true);
    const res = await fetch(`/api/diagnostics/attach?id=${pack.id}&index=${index}`, { method: "POST", body: item.file });
    if (!res.ok) throw new Error((await res.json()).message);
  }
}
async function openFeedbackFolder() {
  try {
    const res = await fetch("/api/diagnostics/folder", { method: "POST" });
    const body = await res.json();
    showToast(res.ok ? `已打开：${body.path}` : body.message, res.ok);
  } catch { showToast("没能打开反馈文件夹"); }
}
/** 单独打开：表单变成一个独立的小窗口，能拖到桌面任何位置。写的字和附件一起带过去；没开成就留在原处。 */
const FORM_ONLY = new URLSearchParams(location.search).get("form") === "1";
const canPopOut = () => !FORM_ONLY && (!window.envalignShell || window.envalignShell >= 2);
function popOutForm(form) {
  const channel = new BroadcastChannel("envalign-form");
  const failed = setTimeout(() => { channel.close(); showToast("没能单独打开，就在这里写吧，写的都还在"); }, 15000);
  channel.onmessage = (e) => {
    if (e.data !== "ready") return;
    clearTimeout(failed);
    clearTimeout(draftTimer);
    channel.postMessage({ note: problemNote, idea: problemIsIdea, files: problemFiles });
    // 交给那个窗口了；以后再点开，从草稿里读
    problemNote = {};
    problemFiles = [];
    draftLoaded = false;
    form.closest("dialog")?.close("cancel");
    setTimeout(() => channel.close(), 1000);
  };
  if (window.envalignShell) tellShell("form");
  else window.open("/?form=1", "envalign-form", "popup,width=820,height=780");
}
/** 独立小窗口里只有表单。 */
async function runFormWindow() {
  document.title = "遇到问题？有想法？";
  document.body.classList.add("form-only");
  await loadDraft();
  await new Promise((resolve) => {
    const channel = new BroadcastChannel("envalign-form");
    channel.onmessage = (e) => { if (e.data?.note) { problemNote = e.data.note; problemIsIdea = e.data.idea; problemFiles = e.data.files; keepDraft(); resolve(); } };
    channel.postMessage("ready");
    setTimeout(resolve, 3000);
  });
  problemFull = true;
  await reportProblem();
  if (window.envalignShell) tellShell("formclose");
  else window.close();
}
/** 放大：表单铺满整个软件窗口；再点缩回去。写的字和附件都不动。 */
let problemFull = false;
function drawZoom(form) {
  const zoom = makeButton(problemFull ? "缩小" : "放大", () => { problemFull = !problemFull; apply(); });
  const apply = () => {
    form.closest("dialog")?.classList.toggle("problem-full", problemFull);
    zoom.textContent = problemFull ? "缩小" : "放大";
    for (const box of form.querySelectorAll("textarea")) growBox(box);
  };
  const tools = document.createElement("div");
  tools.className = "problem-tools";
  if (canPopOut()) tools.appendChild(makeButton("单独打开", () => popOutForm(form)));
  if (!FORM_ONLY) tools.appendChild(zoom);
  tools.appendChild(helpButton("form"));
  form.appendChild(tools);
  requestAnimationFrame(apply);
}
/** 换“遇到问题”还是“有个想法”，格子跟着换；填过的都留着。 */
function drawProblemForm(form) {
  form.replaceChildren();
  drawZoom(form);
  const kinds = document.createElement("div");
  kinds.className = "problem-kinds";
  for (const [idea, label] of [[false, "遇到问题"], [true, "有个想法"]]) {
    const button = makeButton(label, () => { problemIsIdea = idea; keepDraft(); drawProblemForm(form); });
    button.setAttribute("aria-pressed", String(problemIsIdea === idea));
    kinds.appendChild(button);
  }
  form.appendChild(kinds);
  const githubTip = document.createElement("div");
  githubTip.className = "problem-github-tip";
  const githubLine = document.createElement("p");
  githubLine.textContent = "这里的表单不会自动上传。想在 GitHub 上公开反馈、让维护者跟进？打开 github.com/LiuDi-wq/env-align/issues，点 New issue，选“遇到问题”或“有个想法”。";
  const githubDetails = document.createElement("details");
  const githubSummary = document.createElement("summary");
  githubSummary.textContent = "怎么在 GitHub 上发？（点开看）";
  const githubSteps = document.createElement("ol");
  for (const step of [
    "先搜一下有没有相同的 issue；有的话就在那里补充。",
    "点 New issue，选“遇到问题”或“有个想法”的模板。",
    "写清做了什么、看到什么、本来期待什么、什么时候出现，再补 Windows 版本和软件版本；有截图更直观。",
    "GitHub issue 是公开的。密码、Cookie、令牌、邮箱、IP、姓名、电脑名要打码；不要贴未检查的诊断包、私钥或令牌。",
    "没有 GitHub 账号要先注册；不想公开，就直接把这里的反馈存到本机。"
  ]) { const li = document.createElement("li"); li.textContent = step; githubSteps.appendChild(li); }
  githubDetails.append(githubSummary, githubSteps);
  const githubAsk = document.createElement("p");
  githubAsk.textContent = "不会写？把下面几格随便填一填，点“复制问 AI 的话”，把复制的内容和你填的内容一起发给 AI；AI 整理后自己要核对再发。";
  const githubPrivacy = document.createElement("p");
  githubPrivacy.textContent = "发到 GitHub 是公开的；密码、Cookie、邮箱、IP、姓名等隐私不要放进去。";
  githubTip.append(githubLine, githubDetails, githubAsk, githubPrivacy,
    makeButton("复制问 AI 的话", async (button) => { button.textContent = await copyText(issueAiPrompt()) ? "已复制" : "没复制成，请自己选中文字复制"; }),
    makeButton("复制 Issues 地址", async (button) => { button.textContent = await copyText("https://github.com/LiuDi-wq/env-align/issues/new/choose") ? "已复制" : "没复制成，请自己选中文字复制"; }));
  form.appendChild(githubTip);
  for (const [key, label, example] of problemIsIdea ? IDEA_FIELDS : PROBLEM_FIELDS) {
    const row = document.createElement("label");
    const name = document.createElement("span");
    name.textContent = label;
    const box = document.createElement("textarea");
    box.rows = 3;
    box.placeholder = example;
    box.value = problemNote[key] || "";
    box.addEventListener("input", () => { problemNote[key] = box.value; growBox(box); keepDraft(); });
    row.append(name, box);
    form.appendChild(row);
    requestAnimationFrame(() => growBox(box));
  }
  const files = document.createElement("div");
  files.className = "problem-attachments";
  drawFiles(files);
  form.onpaste = (event) => pasteFiles(event, files);
  form.append(files, copyProblem());
}
async function reportProblem() {
  await loadDraft();
  for (;;) {
    const form = document.createElement("div");
    form.className = "problem-form";
    drawProblemForm(form);
    if (await askChoice({ title: "遇到问题？有想法？说说看", lines: ["想到什么写什么，多长都行，不填也能存。写到一半关掉也不会丢。", SCREENSHOT_TIP], content: form, choices: [{ label: "取消", value: "cancel" }, { label: "下一步：看看会存什么", value: "next", primary: true }] }) !== "next") return;
    let pack;
    try {
      const res = await fetch("/api/diagnostics/prepare", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ note: problemNote, pageErrors, idea: problemIsIdea, attachments: problemFiles.map(({ name, file }) => ({ name, size: file.size })) }) });
      pack = await res.json();
      if (!res.ok) throw new Error(pack.message || `HTTP ${res.status}`);
    } catch (error) { showToast(`没做成：${error.message}`); return; }
    const list = document.createElement("div");
    list.className = "problem-files";
    for (const file of pack.files) {
      const item = document.createElement("details");
      const head = document.createElement("summary");
      const name = document.createElement("b");
      name.textContent = file.name;
      head.append(name, `（${file.size}）${file.what}`);
      const text = document.createElement("pre");
      text.textContent = file.text;
      item.append(head, text);
      list.appendChild(item);
    }
    for (const file of pack.attachments) {
      const item = document.createElement("p");
      const name = document.createElement("b");
      name.textContent = `附件/${file.name}`;
      item.append(name, `（${file.size}）原样放，不会打开`);
      list.appendChild(item);
    }
    const choice = await askChoice({
      title: "会存这些",
      warnings: pack.attachments.length ? ["附件里的内容软件没法自动隐藏，请自己看一眼有没有不想给人看的。"] : [],
      lines: [`一共 ${pack.files.length + pack.attachments.length} 个文件，压缩后 ${pack.size}。点名字能看到全部内容。`, "只存在这台电脑上，软件不会上传。发给谁由你决定。", `密码、令牌、IP、邮箱、用户名、电脑名会自动隐藏${pack.hidden ? `，这次藏了：${pack.hidden}` : "，这次没有碰到"}。可能有漏的，请自己看一眼。`],
      content: list,
      choices: [{ label: "返回修改", value: "back" }, { label: "存到下载文件夹", value: "download" }, { label: "存到桌面", value: "save", primary: true }],
    });
    if (choice === "back") continue;
    if (choice !== "download" && choice !== "save") return;
    try { await sendAttachments(pack); } catch (error) { showToast(`附件没放成：${error.message}`); return; }
    if (choice === "download") {
      const a = document.createElement("a");
      a.href = `/api/diagnostics/download?id=${pack.id}`;
      a.download = pack.fileName;
      a.click();
      showToast(`正在存到下载文件夹：${pack.fileName}`, true);
      return;
    }
    let saved;
    clearTimeout(draftTimer);
    try {
      const res = await fetch(`/api/diagnostics/save?id=${pack.id}`, { method: "POST" });
      saved = await res.json();
      if (!res.ok) throw new Error(saved.message || `HTTP ${res.status}`);
    } catch (error) { keepDraft(); showToast(error.message); return; }
    const written = problemText();
    problemNote = {};
    problemFiles = [];
    const tools = document.createElement("div");
    tools.className = "inline-actions";
    tools.append(makeButton("再打开一次文件夹", openFeedbackFolder), copyProblem(written));
    await askChoice({ title: "存好了，文件夹已经弹出来", lines: [saved.path, "以后想找，点最上面的“打开反馈文件夹”。", "存了两样，内容一样：文件夹可以直接打开看，压缩包拿来发给别人。你填的说明也在里面。", "接下来：把压缩包发给帮你维护的人。发之前自己看一眼。"], content: tools, choices: [{ label: "好了", value: "ok", primary: true }] });
    return;
  }
}

// ── 使用引导：第一次打开自动出现，可以跳过；以后点“使用引导”先出目录，自己选看哪一块 ──
const GUIDE = [
  { title: "欢迎使用环境特征对齐器", menu: "这软件是干什么的", text: [
    "把电脑的时区、语言、格式等设置，临时换成你选的地区，用完一键还原。",
    "界面从上到下：状态、目标地区、模板、按钮、检测结果。",
    "第一次启动会先备份原来的设置，以后照备份还原。",
    "有的网站和服务不许掩盖所在地，账号可能受影响，用之前先看它们的规定。",
    "引导只讲解，不改电脑。",
  ] },
  { target: "#helpRow", title: "看不懂就点问号", text: ["黄色的“？”，点一下，就在原地给出解释，不会盖住别的。", "收起来：点解释右边的“×”，或再点一下同一个“？”。点别的“？”，就换成那一块的解释。", "不想看见问号，就点这个开关，变灰就全收起来；想要再点一下。"] },
  { target: ".region-select", title: "选目标地区", text: ["想换成哪个地区就选哪个。选“自动”，启动时会联网查你的出口 IP，看它在哪个地区，再按那个地区改；“标准”“深度”和自己做的模板都能配它用。", "启动过一次就会记住。"] },
  { target: "#templateList", title: "选模板", text: ["模板决定改哪些项目，点一下就选中。", "“标准”只改时区、环境变量和浏览器。“深度”还会改语言和区域格式，期间可能打不了中文。"] },
  { target: ".template-tools", title: "做自己的模板", text: ["选一个差不多的，点“以它为蓝本新建”，起名字，改勾选。", "常用的“设为默认”，以后打开就已选好。上移、下移调顺序。"] },
  { target: "#btnPreview", title: "先看看会改什么", text: ["列出每一项现在是什么、会改成什么。只看不改。"] },
  { target: "#btnOn", title: "启动", text: ["点了才真的改。第一次要确认备份。改完重启浏览器才生效。", "进度条做完一步填一截，下面写着正在做什么。卡住了会提醒你怎么办。", "做完就能关窗口，设置一直有效，直到点“还原日常配置”。", "做完会自动重新检测一次，不用再手动点“重新检测”。", "正在改时不要关；万一关了，再打开点“继续恢复”。"] },
  { target: "#btnOff", title: "还原", text: ["不用了就点这里，改过的都恢复原样。卸载前也先点它。", "做完会自动查一遍。万一有没还原好的，会弹窗告诉你是哪几项、怎么办。", "以前做过什么，看最下面的“最近操作”。"] },
  { target: "#remindRow", title: "提醒还原：开或关", text: ["绿色是开着。没还原就退出、开满 3 天还没还原、还原后还有没还原好的，都会弹窗提醒你。", "不想看就点一下，变灰就是关了，想开再点一下。提醒的弹窗里勾“以后不再提醒”，也是关掉它。"] },
  { target: "#btnRefresh", title: "检测", text: ["“重新检测”看各项设置和出口 IP 是否一致，会联网，不改设置，结果在按钮下面。", "“对齐结果报告”能把结果下载成文件。"] },
  { target: "#btnProblem", title: "遇到问题或有想法", text: ["点这里，先选“遇到问题”还是“有个想法”，再照着填空。写多少字都行，写一半关掉，字也还在。", "图片、视频、文档都能附上：点“添加文件”，或截图后按 Ctrl + V 贴进来。", "嫌小就点“放大”；点“单独打开”，能拖到桌面任何位置。"] },
  { target: "#btnTheme", title: "换颜色", text: ["界面有亮、暗两种颜色，点一下就换。白天用亮的，晚上用暗的不刺眼。", "选好就记住了，下次打开还是这个。"] },
  { target: "#btnFeedbackFolder", title: "填好的存在哪里", text: ["填完点“下一步”，先看里面有什么，再点“存到桌面”。只存在你的电脑上，不会上传。", "存在桌面的“问题和创意反馈”里，存好自动弹出来。以后想找，点这个按钮。", "要给别人看，就把里面的压缩包发过去。", "窗口打不开时，去开始菜单点“环境特征对齐器 导出诊断包”。"] },
  { target: "#btnGuide", title: "讲完了", text: ["忘了怎么用就点这里，想看哪块选哪块。"] },
];
// 旧启动器不支持留在后台，就不讲这一块
if (window.envalignShell) GUIDE.splice(-1, 0, { target: "#backgroundRow", title: "设置关窗口时怎么办", text: [
  "点这个开关来设点 × 的行为：绿色是“留在后台”，灰色是“直接关闭”。设一次一直有效。点窗口的最小化按钮，或双击底部任务栏图标，不管这个开关都会缩到右下角托盘。",
  "留在后台时，软件缩到屏幕右下角的图标里。没看到图标，就点那里的小箭头 ^ 找。",
  "左键点图标，打开窗口。右键点图标，可以直接启动、还原，或者完全关闭。",
] });
let guideOpen = false;
function showGuide(fromMenu = false) {
  if (guideOpen) return;
  guideOpen = true;
  closeHelp();
  let step = fromMenu ? -1 : 0;
  let marked = null;
  const dialog = document.createElement("dialog");
  dialog.className = "choice-dialog guide-dialog";
  const make = (tag, text, className) => { const el = document.createElement(tag); el.textContent = text; if (className) el.className = className; return el; };
  const place = () => {
    dialog.style.top = dialog.style.bottom = "";
    if (!marked) return;
    // 放在圈出来的地方下面；下面放不下就放上面
    const box = marked.getBoundingClientRect();
    const need = dialog.offsetHeight + 32;
    if (box.bottom + need <= innerHeight) dialog.style.top = `${box.bottom + 16}px`;
    else if (box.top >= need) dialog.style.top = `${box.top - need + 16}px`;
    else dialog.style.top = `${Math.max(8, innerHeight - dialog.offsetHeight - 8)}px`;
  };
  const show = () => {
    const page = step < 0 ? { title: "想看哪一块？", text: [] } : GUIDE[step];
    const last = step === GUIDE.length - 1;
    marked?.classList.remove("guide-target");
    marked = page.target ? document.querySelector(page.target) : null;
    marked?.classList.add("guide-target");
    marked?.scrollIntoView({ block: "start" });
    dialog.classList.toggle("is-overview", !marked);
    const row = make("div", "", "choice-actions");
    const button = (label, primary, action) => { const b = make("button", label, `btn ${primary ? "btn-refresh" : "btn-off"}`); b.type = "button"; b.addEventListener("click", action); row.append(b); return b; };
    if (step < 0) {
      const list = make("div", "", "guide-menu");
      GUIDE.slice(0, -1).forEach((item, i) => {
        const b = make("button", item.menu || item.title, "btn btn-off btn-small");
        b.type = "button";
        b.addEventListener("click", () => { step = i; show(); });
        list.append(b);
      });
      button("关闭", false, () => dialog.close());
      button("从头看一遍", true, () => { fromMenu = false; step = 0; show(); });
      dialog.replaceChildren(make("h3", page.title), list, row);
      place();
      list.firstChild.focus();
      return;
    }
    if (!last) button(fromMenu ? "关闭" : "跳过", false, () => dialog.close());
    if (fromMenu) button("回目录", false, () => { step = -1; show(); });
    else if (step > 0) button("上一步", false, () => { step -= 1; show(); });
    const next = button(last ? "知道了" : step === 0 ? "开始" : "下一步", true, () => { if (last) dialog.close(); else { step += 1; show(); } });
    dialog.replaceChildren(make("h3", page.title), ...page.text.map(t => make("p", t)), make("p", `${step + 1} / ${GUIDE.length}`, "guide-count"), row);
    place();
    next.focus();
  };
  addEventListener("resize", place);
  dialog.addEventListener("close", () => {
    removeEventListener("resize", place);
    marked?.classList.remove("guide-target");
    dialog.remove();
    guideOpen = false;
    if (!book.guideSeen) changeTemplates({ action: "guide" });
  });
  document.body.append(dialog);
  dialog.showModal();
  show();
}

// ── 预览：只看，不改 ──
const PREVIEW_ITEMS = { system_timezone: "timezone", environment: "environment", browser_policies: "browser", user_languages: "languages", user_culture: "formats" };
const TIMEZONE_NAMES = { "China Standard Time": "北京时间", "Eastern Standard Time": "美国东部时间", "Central Standard Time": "美国中部时间", "Mountain Standard Time": "美国山地时间", "US Mountain Standard Time": "美国亚利桑那时间", "Pacific Standard Time": "美国太平洋时间", "Alaskan Standard Time": "美国阿拉斯加时间", "Hawaiian Standard Time": "美国夏威夷时间", "GMT Standard Time": "英国时间", "Tokyo Standard Time": "日本时间", "Singapore Standard Time": "新加坡时间", "AUS Eastern Standard Time": "澳大利亚东部时间", "W. Europe Standard Time": "德国时间", "Romance Standard Time": "法国时间" };
const languageNames = new Intl.DisplayNames("zh-CN", { type: "language" });
function languageName(tag) {
  try { const name = languageNames.of(tag); return name && name !== tag ? `${name}（${tag}）` : tag; } catch { return tag; }
}
/** 给代号补上中文名，代号照样留着。 */
function plainSetting(id, line) {
  if (id === "system_timezone") return TIMEZONE_NAMES[line] ? `${TIMEZONE_NAMES[line]}（${line}）` : line;
  if (id === "user_languages" || id === "user_culture") return line.split("、").map(tag => /^[a-z]{2,3}(-|$)/iu.test(tag) ? languageName(tag) : tag).join("、");
  if (id === "browser_policies") return line.replace("disable_non_proxied_udp", "不走代理就不连（disable_non_proxied_udp）");
  return line;
}
async function showPreview() {
  const region = document.getElementById("regionSelect")?.value || "us";
  const items = checkedItems();
  const level = levelOf(items);
  const button = document.getElementById("btnPreview");
  button.disabled = true;
  try {
    const data = await readJson(`/api/fix/preview?${new URLSearchParams({ region, level, items: items.join(",") })}`);
    const order = Object.values(PREVIEW_ITEMS);
    const rows = [...data.rows].sort((a, b) => order.indexOf(PREVIEW_ITEMS[a.id]) - order.indexOf(PREVIEW_ITEMS[b.id]));
    const option = [...document.getElementById("regionSelect").options].find(o => o.value === data.region);
    await askChoice({
      title: `预览：启动“${selectedTemplate().name}”，换成${option ? option.text : data.region}`,
      lines: ["这里只看不改。点“启动”才会真的改。"],
      table: {
        head: ["项目", "现在", "会改成"],
        rows: rows.map(r => [[ITEMS[PREVIEW_ITEMS[r.id]].label, ...(r.restoring ? ["（没勾，会还原）"] : [])], r.now.map(x => plainSetting(r.id, x)), r.same ? ["不变"] : r.after.map(x => plainSetting(r.id, x))]),
      },
      choices: [{ label: "关闭", value: "cancel", primary: true }],
    });
  } catch (err) { showToast(`没预览成，什么都没改：${err.message}`); }
  finally { button.disabled = document.getElementById("btnOn").disabled; }
}

// ── 留在后台、关窗口 ──
const backgroundSwitch = () => document.getElementById("backgroundSwitch");
/** “提醒还原”开关：没还原就退出、还原后还有没还原好的，要不要弹窗提醒。 */
const remindSwitch = () => document.getElementById("remindSwitch");
function showRemindSwitch() {
  remindSwitch().checked = !book.remindOff;
  document.getElementById("remindText").textContent = book.remindOff ? "提醒还原：关" : "提醒还原：开";
}
async function setRemind(on) {
  const error = await changeTemplates({ action: "remind", id: on ? "on" : "off" });
  showRemindSwitch();
  if (error) showToast(`没有存成：${error}`);
  else showToast(on ? "没还原就退出时，会先提醒你" : "以后不再弹窗提醒还原。想要时，点最上面的“提醒还原”打开", true);
}
remindSwitch()?.addEventListener("change", () => setRemind(remindSwitch().checked));
/** 弹窗里的“以后不再提醒”。 */
function makeRemindCheck() {
  const label = document.createElement("label"), box = document.createElement("input");
  label.className = "remind-check";
  box.type = "checkbox";
  label.append(box, "以后不再提醒（最上面的“提醒还原”能再打开）");
  return { label, done: () => box.checked ? setRemind(false) : void 0 };
}
/** 刷新各个开关。后台运行那个，只有支持的启动器才显示，免得点了没用。 */
function showBackgroundSwitch() {
  showRemindSwitch();
  showHelpSwitch();
  if (!window.envalignShell) return;
  document.getElementById("backgroundRow").hidden = false;
  backgroundSwitch().checked = book.background === true;
  document.getElementById("backgroundText").textContent = book.background ? "点 × 留在后台" : "点 × 直接关闭";
  showTrayHint();
  showTrayTipOnce();
}
async function changeBackground() {
  const on = backgroundSwitch().checked;
  const problem = await changeTemplates({ action: "background", id: on ? "on" : "off" });
  showBackgroundSwitch();
  if (problem) showToast(`没有改成：${problem}`);
  else showToast(on ? "已设好：以后点 × 都留在后台，点屏幕右下角的图标再打开" : "已设好：以后点 × 都直接关闭", true);
}
backgroundSwitch()?.addEventListener("change", changeBackground);

function showTrayHint() {
  if (document.getElementById("trayHint")) return;
  const row = document.getElementById("backgroundRow");
  if (!row) return;
  const hint = document.createElement("span");
  hint.id = "trayHint";
  hint.className = "tray-hint";
  hint.textContent = "最小化 → 右下角托盘 · 左键图标恢复";
  hint.title = "点窗口的最小化按钮，或双击底部任务栏图标，都会缩到右下角托盘；左键点托盘里的蓝盾图标即可恢复窗口。";
  row.insertAdjacentElement("afterend", hint);
}
function showTrayTipOnce() {
  if (book.trayTipSeen === true) return;
  book.trayTipSeen = true;
  // 记在用户数据里，不跟 WebView2 数据目录/端口走，换目录也不会再弹。
  changeTemplates({ action: "traytip" }).then((problem) => { if (problem) book.trayTipSeen = false; });
  setTimeout(() => showToast("小提示：点最小化或双击底部任务栏图标，会缩到右下角托盘；左键点蓝盾图标恢复窗口。", true), 1200);
}
let replies = 0;
/** 回启动器的话：received 收到了，stay 不关，hide 留在后台，quit 退出。 */
const tellShell = (reply) => { document.title = `EnvAlign:${reply}:${++replies}`; };
/** 右键菜单最上面显示现在开没开；没变就不说。 */
let lastState = "";
function tellState(state) {
  if (!window.envalignShell || state === lastState) return;
  lastState = state;
  tellShell(state);
}
/** 正在做图标菜单里点的事。做成了不弹窗口；要用户确认、或者没做成，才把窗口叫出来。 */
let fromTray = false;
function callWindow() {
  if (!fromTray) return;
  fromTray = false;
  tellShell("show");
}
/** 忘了还原时提醒：开满 3 天提一次，之后每 3 天再提。软件开着或留在后台才提醒得到。 */
async function remindRestore() {
  if (document.querySelector("dialog")) return;
  let reminder;
  try { reminder = await readJson("/api/reminder"); } catch { return; }
  if (!reminder.due || document.querySelector("dialog")) return;
  if (window.envalignShell) tellShell("show");
  const check = makeRemindCheck();
  const answer = askChoice({ title: `已经开了 ${reminder.days} 天，还没有还原`, lines: ["电脑的时间、语言等设置现在还是换过的。", "还要用就点“先不还原”，过 3 天再提醒你。"], content: check.label, choices: [{ label: "先不还原", value: "later" }, { label: "现在还原", value: "restore", primary: true }] });
  await changeTemplates({ action: "reminded" });
  const choice = await answer;
  await check.done();
  if (choice === "restore") document.getElementById("btnOff").click();
}

// ── 出口 IP 变化提醒：只提醒，不自动改；点“切换”才走正常启动流程。 ──
const EGRESS_WATCH_MS = 30000;
const egressWhere = (m) => m ? `${m.country || "未知国家"} / ${m.timezone || "未知时区"}` : "未知";
function egressWatchNext(ms) { clearTimeout(egressWatchTimer); egressWatchTimer = setTimeout(egressWatchTick, ms); }
async function egressWatchTick() {
  if (egressWatchBusy) return;
  if (!document.getElementById("btnOn") || uiState.fixActive || document.querySelector("dialog[open]")) { egressWatchNext(5000); return; }
  egressWatchBusy = true;
  try {
    const res = await fetch("/api/ip-now");
    if (!res.ok) return;
    const now = await res.json();
    if (!now?.ok || !now.ip) return;
    const previous = egressWatchMetadata;
    egressWatchMetadata = now;
    if (!previous || previous.ip === now.ip) return; // 第一次只记基准；同 IP 不打扰
    if (window.envalignShell) tellShell("show");
    if (!now.region) {
      showToast(`出口 IP 变了（${egressWhere(now)}），没有匹配到内置地区，设置没有改`);
      return;
    }
    if (previous.region === now.region) {
      showToast(`出口 IP 变了，但仍匹配 ${REGION_LABELS[now.region] || now.region}，设置不用改`);
      return;
    }
    const answer = await askChoice({
      title: "出口 IP 变了，要切换地区吗？",
      lines: [
        `原出口：${egressWhere(previous)}`,
        `新出口：${egressWhere(now)}`,
        `新出口匹配到：${REGION_LABELS[now.region] || now.region}`,
        "点“切换”：按当前模板和强度，用新地区重新对齐。",
        "点“保持”：继续用原来的地区，不改设置。"
      ],
      choices: [{ label: "保持", value: "keep" }, { label: "切换", value: "switch", primary: true }]
    });
    if (answer !== "switch") { showToast("保持原来的地区，没有改动设置", true); return; }
    const sel = document.getElementById("regionSelect");
    if (!sel) return;
    sel.value = now.region;
    userPickedRegion = now.region;
    showToast(`将改用 ${REGION_LABELS[now.region] || now.region}`);
    await persistOn();
  } catch (err) {
    // 网络暂时失败：下次再查，不打扰。
  } finally {
    egressWatchBusy = false;
    egressWatchNext(EGRESS_WATCH_MS);
  }
}
function startEgressWatch() { egressWatchNext(5000); }
window.envalignIpWatch = { checkNow: egressWatchTick, resetBaseline: () => { egressWatchMetadata = null; } };
// ── 节点体检（外部网站）：只给链接、说明和可复制的提示词，不抓取、不自动上传。 ──
async function copyNodePrompt(id, button) {
  const text = NODE_CHECK_IP_PRIORITY_PROMPT + NODE_CHECK_PROMPTS[id];
  if (!text) return;
  const purpose = String(nodeCheckPurpose || "").trim() || "未说明";
  const ok = await copyText(`【我这次查这个出口的用途】${purpose}\n\n${text}`);
  showToast(ok ? "提示词已复制。把它和网页上的报告一起发给 AI。" : "没复制成，请选中提示词自己复制", ok);
  if (ok && button) { const old = button.textContent; button.textContent = "已复制"; setTimeout(() => { button.textContent = old; }, 1600); }
}
async function openNodeSite(id) {
  const site = NODE_CHECK_SITES.find(s => s.id === id);
  if (!site) return;
  try {
    const res = await fetch(`/api/node-check/open?site=${encodeURIComponent(id)}`, { method: "POST" });
    if (!res.ok) throw new Error("open failed");
  } catch { showToast(`没能打开浏览器，请手动访问：${site.url}`); }
}
function bindNodeCheckActions() {
  const purpose = document.getElementById("nodeCheckPurpose");
  if (purpose) {
    purpose.value = nodeCheckPurpose;
    purpose.addEventListener("input", () => { nodeCheckPurpose = purpose.value; });
  }
  document.getElementById("btnNodeCheck")?.addEventListener("click", () => {
    const panel = document.getElementById("nodeCheckPanel");
    if (!panel) return;
    panel.hidden = !panel.hidden;
    if (!panel.hidden) panel.scrollIntoView({ block: "nearest" });
  });
  document.getElementById("btnNodeCheckClose")?.addEventListener("click", () => { const p = document.getElementById("nodeCheckPanel"); if (p) p.hidden = true; });
  document.getElementById("btnNodeCtaClose")?.addEventListener("click", () => { const b = document.getElementById("nodeCheckSuccess"); if (b) b.hidden = true; });
  document.querySelectorAll("[data-node-open]").forEach(b => b.addEventListener("click", () => openNodeSite(b.dataset.nodeOpen)));
  document.querySelectorAll("[data-node-copy]").forEach(b => b.addEventListener("click", () => copyNodePrompt(b.dataset.nodeCopy, b)));
}
function nodeCheckSitesHtml() {
  return NODE_CHECK_SITES.map(site => `<div class="nodecheck-item"><div><h4>${site.name}</h4><p>${site.desc}</p></div><div class="nodecheck-actions"><button type="button" class="btn btn-refresh btn-small" data-node-open="${site.id}">打开网站</button><button type="button" class="btn btn-off btn-small" data-node-copy="${site.id}">复制提示词</button></div></div>`).join("");
}
function nodeCheckSuccessHtml() {
  return `<div id="nodeCheckSuccess" class="nodecheck-success" hidden>`
    + `<div class="nodecheck-success-title"><strong>已对齐完成。想看看当前出口是否干净？</strong><button type="button" class="btn btn-off btn-small" id="btnNodeCtaClose">关闭</button></div>`
    + `<p>点网站链接用默认浏览器打开，自己看报告；不懂就把报告和对应提示词一起发给 AI。软件不会自动打开网站或上传报告。</p>`
    + `<div class="nodecheck-actions">${NODE_CHECK_SITES.map(site => `<button type="button" class="btn btn-off btn-small" data-node-open="${site.id}">${site.name}</button>`).join("")}<button type="button" class="btn btn-refresh btn-small" data-node-copy="combined">复制合并提示词（推荐）</button></div></div>`;
}
function nodeCheckPanelHtml() {
  return `<section class="report-panel nodecheck-panel" id="nodeCheckPanel" hidden>`
    + `<div class="report-head"><h3>节点体检（外部网站）</h3><button type="button" class="btn btn-off btn-small" id="btnNodeCheckClose">收起</button></div>`
    + `<p class="nodecheck-priority"><strong>先说清楚：</strong>网站一般先看 IP 的区域、网络类型和信誉，再看时区、语言这些环境特征。<strong>IP 不行，环境特征对齐得再齐也不保证有用。</strong>“好 IP”没有统一标准，要看用途。下面让 AI 根据报告分析：是否和用途、地区匹配；是不是普通宽带或移动网络；有没有被标成机房、代理 VPN、Tor 或黑名单；风险分、共享和历史记录；IPv4/IPv6/DNS 是否一致；稳不稳定。不能只凭一家分数就下“干净”“安全”的结论。</p>`
    + `<label class="nodecheck-purpose"><b>这次查这个出口是做什么用？（可不填）</b><input id="nodeCheckPurpose" type="text" maxlength="160" placeholder="例如：家里宽带自查 / 公司网络检查 / 上线前看 IP 信誉"></label>`
    + `<p class="nodecheck-privacy">这些是外部网站：软件不会自动读取报告，也不会替你上传。点网站才用默认浏览器打开。把报告发给 AI，就等于把报告里的信息发给了 AI 服务——不要贴密码、Cookie、登录凭证，结果仅供参考。</p>`
    + `<p class="nodecheck-model-tip">想让 AI 分析得更稳：用你能选到的最新旗舰通用模型，打开深度思考/高推理强度，关掉联网搜索；不要用快速模式或小模型。</p>`
    + nodeCheckSitesHtml()
    + `<div class="nodecheck-combined"><p>三份网站各有各的用处。把报告都拿到后，推荐用合并提示词一起问 AI；上面填的用途会写进提示词开头。</p><button type="button" class="btn btn-refresh btn-small" data-node-copy="combined">复制合并提示词（推荐）</button></div>`
    + `</section>`;
}


/** 图标菜单的“启动”“还原日常配置”，由启动器调用。 */
window.envalignTray = async (action) => {
  fromTray = true;
  if (document.querySelector("dialog")) return callWindow();
  if (document.getElementById("btnOn")?.disabled !== false) return showToast(BUSY_MESSAGE);
  if (document.getElementById("btnRecover").classList.contains("is-visible")) return showToast("上次的操作没有做完，请先点“继续恢复”");
  if (action === "check") return refresh(true);
  if (action === "restore") {
    if (lastState === "off") return showToast("现在没有开启，不用还原");
    return persistOff();
  }
  selectedId = book.defaultId;
  renderTemplates();
  document.getElementById("regionSelect").value = book.region;
  return persistOn();
};
let closing = false;
/** 点了窗口的 × 或图标菜单的“完全关闭”（quit 为 true）时，由启动器调用。 */
window.envalignClose = async (quit = false) => {
  tellShell("received");
  if (closing) return;
  closing = true;
  try { tellShell(await decideClose(quit)); }
  finally { closing = false; }
};
async function decideClose(quit) {
  if (!quit && book.background) return "hide";
  let status = null;
  try { status = await (await fetch("/api/status", { signal: AbortSignal.timeout(3000) })).json(); } catch {}
  // 平时照设置直接关，不问。只有两种情况例外：正做到一半；没还原就关，而且没关掉提醒
  if (status?.busy) {
    const answer = await askChoice({ title: "正在操作，还没做完", lines: ["现在关掉会停在一半，下次打开要点“继续恢复”。", "点“留在后台”，它会接着做完。"], choices: [{ label: "先不关", value: "stay" }, { label: "仍然关闭", value: "quit" }, { label: "留在后台", value: "hide", primary: true }] });
    return answer === "cancel" ? "stay" : answer;
  }
  if (typeof status?.mode !== "string" || status.mode === "daily" || book.remindOff) return "quit";
  const check = makeRemindCheck();
  const answer = await askChoice({
    title: "还没有还原",
    lines: ["关掉以后，改过的设置还在，会一直有效，重启电脑也一样。", "还要用就直接退出；不用了就先还原。", "想暂时收起来，就选“留在后台（缩到托盘）”，设置照常有效。"],
    content: check.label,
    choices: [{ label: "先不关", value: "stay" }, { label: "留在后台（缩到托盘）", value: "hide" }, { label: "直接退出", value: "quit" }, { label: "现在还原", value: "restore", primary: true }]
  });
  await check.done();
  if (answer === "restore") document.getElementById("btnOff").click();
  if (answer === "hide") return "hide";
  return answer === "quit" ? "quit" : "stay";
}

// ── 操作按钮 ──
async function persistOn() {
  const region = document.getElementById("regionSelect")?.value || "us";
  const items = checkedItems();
  const level = levelOf(items);
  const effects = [`这次会改：${shownItems(items).map(id => ITEMS[id].effect).join("；")}。`, ...(items.includes("timezone") ? [TIMEZONE_EFFECT] : [])];
  if (items.includes("browser")) effects.push(BROWSER_LIMIT_TEXT + BROWSER_LIMIT_REASON);
  let precheck;
  try { precheck = await readJson("/api/fix/precheck"); }
  catch (err) { showToast(`启动前没查成，什么都没改：${err.message}`); return; }
  if (precheck.first) {
    const o = precheck.originals;
    const env = Object.entries(o.environment).filter(([, v]) => v !== null).map(([k, v]) => `${k}=${v}`).join("，");
    const stale = precheck.staleBackup;
    const cautious = precheck.warnings.length > 0 || Boolean(stale);
    const choice = await askChoice({
      title: "确认要备份的“原来的设置”",
      warnings: stale ? [...precheck.warnings, `上次启动没有成功，留下的旧备份（${new Date(stale.createdAt).toLocaleString("zh-CN", { hour12: false })}）和现在不一样：${stale.differs.map(id => CHANGE_LABELS[id] || id).join("、")}。继续会按现在的设置重新备份，旧的另存。`] : precheck.warnings,
      lines: [
        "以后点“还原日常配置”，会按下面这些还原：",
        `时区：${orUnset(o.timezone)}`,
        `语言：${orUnset(o.languages.join("、"))}`,
        `输入法：${o.inputMethods.length} 个`,
        `区域格式：${orUnset(o.culture)}`,
        `环境变量：${orUnset(env)}`,
        `浏览器策略：${Object.keys(o.browserPolicies).length} 项已有值`,
        ...effects,
      ],
      choices: [{ label: "取消", value: "cancel", primary: cautious }, { label: stale ? "重新备份并启动" : "没问题，备份并启动", value: "ok", primary: !cautious }],
    });
    if (choice !== "ok") return;
  } else if (level !== "standard" && !fromTray) {
    const choice = await askChoice({ title: "确认要改的项目", lines: [...effects, "之前改过、这次没有勾选的项目，会还原成开启前的样子。"], choices: [{ label: "取消", value: "cancel" }, { label: "继续", value: "ok", primary: true }] });
    if (choice !== "ok") return;
  }
  showBusy();
  window.scrollTo({ top: 0, behavior: "smooth" }); // 进度在最上面，按钮在下面时会看不见
  dispatchUi({ type: "fix-action", action: "on" });
  if (region !== book.region) changeTemplates({ action: "region", id: region }); // 记住地区，下次打开不用再选
  const res = await fetch(`/api/fix/on?region=${encodeURIComponent(region)}&level=${encodeURIComponent(level)}&items=${items.join(",")}${precheck.first ? "&confirm=1" : ""}${precheck.staleBackup ? "&replace=1" : ""}`, { method: "POST" });
  if (!res.ok) await showRefused(res);
  // 事件流驱动 UI 更新
}

async function persistRecover() {
  showBusy();
  window.scrollTo({ top: 0, behavior: "smooth" }); // 进度在最上面，按钮在下面时会看不见
  dispatchUi({ type: "fix-action", action: "recover" });
  const res = await fetch("/api/fix/recover", { method: "POST" });
  if (!res.ok) await showRefused(res);
}

async function persistOff() {
  let mine = "keep";
  try {
    const { changes } = await readJson("/api/fix/off-preview");
    if (changes.length > 0) {
      mine = await askChoice({
        title: "这些设置你中途改过",
        lines: changes.map(c => `${CHANGE_LABELS[c.id] || c.id}${c.key ? " " + c.key : ""}：现在是 ${orUnset(c.current)}，开启前是 ${orUnset(c.original)}`),
        choices: [{ label: "取消", value: "cancel" }, { label: "全部改回开启前", value: "discard" }, { label: "保留我改的", value: "keep", primary: true }],
      });
      if (mine === "cancel") return;
    }
  } catch (err) { showToast(`还原前没查成，什么都没改：${err.message}`); return; }
  showBusy();
  window.scrollTo({ top: 0, behavior: "smooth" }); // 进度在最上面，按钮在下面时会看不见
  dispatchUi({ type: "fix-action", action: "off" });
  const res = await fetch(`/api/fix/off?mine=${mine}`, { method: "POST" });
  if (!res.ok) await showRefused(res);
}

function startCheck() {
  if (!sseOpen) { pendingStart = true; return; }
  $("#detectCard").classList.add("visible");
  fetch(`/api/check/start?region=${encodeURIComponent(document.getElementById("regionSelect")?.value || "auto")}`, { method: "POST" }).then(res => {
    if (!res.ok) {
      scrollToResultOnce = false;
      $("#detectCard").classList.remove("visible");
      const loadingText = document.querySelector("#content .loading p");
      const message = res.status === 409
        ? "正在启动或还原，做完再点"
        : res.status === 401
          ? "窗口和后台连不上了，请关掉软件再打开"
          : `没能开始检测（HTTP ${res.status}）`;
      if (loadingText) loadingText.textContent = message;
      showToast(message);
    }
  });
}

function refresh(manual = false) {
  if (manual) scrollToResultOnce = true;
  document.getElementById("staleNote")?.remove();
  startCheck();
}
let initialCheckStarted = false;
let autoCheckTimer = 0;
/** 切换成功后，等 summary 这一轮渲染结束再自动检测，避免仍处于 fix 锁里。 */
function scheduleAutoCheck() {
  clearTimeout(autoCheckTimer);
  autoCheckTimer = setTimeout(() => { autoCheckTimer = 0; refresh(); }, 0);
}

// ── 原有渲染逻辑 ──
const REGION_LABELS = {
  auto: "自动（按当前出口 IP）", us: "美国（东部）", "us-central": "美国（中部）", "us-mountain": "美国（山地）",
  "us-pacific": "美国（太平洋）", "us-arizona": "美国（亚利桑那）", "us-alaska": "美国（阿拉斯加）", "us-hawaii": "美国（夏威夷）",
  eu: "欧洲（英国）", jp: "日本", sg: "新加坡", cn: "中国", au: "澳大利亚", ca: "加拿大（东部）", de: "德国", fr: "法国"
};

// 地区选项来自服务端（与 CLI --region 同一事实源）；失败时保留静态 us 项。
// #89 渲染收敛：一次会话仅请求一次 /api/regions（首个成功结果即缓存），每次调用复用缓存填充，
// 但缓存失败不记（下次可重试），且不覆盖用户已选的地区。
async function loadRegions() {
  const sel = document.getElementById("regionSelect");
  if (!sel) return;
  try {
    if (!cachedRegions) {
      const res = await fetch("/api/regions");
      if (!res.ok) return;
      cachedRegions = await res.json();
    }
    sel.innerHTML = cachedRegions.regions.map(r => `<option value="${esc(r.code)}">${REGION_LABELS[r.code] || esc(r.code)}</option>`).join("");
    if ((!sel.value || !cachedRegions.regions.some(r => r.code === sel.value)) && userPickedRegion === null) sel.value = cachedRegions.default;
  } catch { /* 回落静态选项 */ }
}

function updateAdminNotice(isAdmin) {
  const existing = document.getElementById("adminWarning");
  if (isAdmin !== false) { if (existing) existing.remove(); return; }
  if (existing) return;
  const bar = document.querySelector(".status-bar");
  if (!bar) return;
  const warning = document.createElement("div");
  warning.id = "adminWarning";
  warning.className = "admin-warning";
  warning.setAttribute("role", "alert");
  warning.innerHTML = "<strong>未以管理员身份运行：对齐不会生效。</strong>请关闭这个窗口，右键桌面“环境特征对齐器”快捷方式，选“以管理员身份运行”。";
  bar.insertAdjacentElement("afterend", warning);
}
async function loadStatus({ keepHint = false } = {}) {
  try {
    const res = await fetch("/api/status");
    if (!res.ok) {
      const dot = $("#statusDot"), txt = $("#statusText");
      dot.className = "status-dot off";
      txt.textContent = res.status === 401 ? "窗口和后台连不上了，请关掉软件再打开" : `服务异常（HTTP ${res.status}）`;
      return;
    }
    const status = await res.json();
    updateAdminNotice(status.isAdmin);
    clearTimeout(busyTimer);
    if (status?.busy === "fix") {
      showBusy();
      document.getElementById("btnRecover")?.classList.remove("is-visible");
      waitingBusy = true;
      busyTimer = setTimeout(() => loadStatus({ keepHint }), 1500);
      return;
    }
    if (waitingBusy) { waitingBusy = false; setButtonsDisabled(false); }
    const dot = $("#statusDot"), txt = $("#statusText");
    if (!status || typeof status.mode !== "string") {
      dot.className = "status-dot off";
      txt.textContent = "状态数据异常";
      return;
    }
    if (status.mode !== "daily") { dot.className = "status-dot on"; txt.textContent = statusLabel(status); }
    else { dot.className = "status-dot off"; txt.textContent = statusLabel(status); }
    // 按钮跟着变色：没开时“启动”是绿的，开着时“还原日常配置”是橙的
    document.body.classList.toggle("is-on", status.mode !== "daily");
    tellState(status.mode !== "daily" ? "on" : "off");
    const sel = document.getElementById("regionSelect");
    const hint = document.getElementById("regionHint");
    // #89 地区选择保留：loadStatus 仅在用户未手动选择时设置默认地区，绝不覆盖用户选择。
    if (sel) { sel.disabled = false; if (userPickedRegion !== null) sel.value = userPickedRegion; else sel.value = status.mode !== "daily" && status.target?.region ? status.target.region : book.region; }
    activeTarget = status.target ?? null;
    renderTemplates();
    const needsRecovery = status.transaction?.kind !== "none" || status.health === "recovery_required";
    if (hint) { hint.style.display = needsRecovery ? "inline" : "none"; hint.textContent = "上次的操作没有做完，请先点“继续恢复”"; }
    // 未对齐策略槽（ADR-0011 每槽降级）：逐槽展示
    const policyHint = $("#browserHint");
    const POLICY_SLOT_LABELS = {
      "chrome.accept_language": "Chrome/AcceptLanguage", "chrome.webrtc": "Chrome/WebRTC 防泄漏", "chrome.application_locale": "Chrome/ApplicationLocale",
      "edge.accept_language": "Edge/AcceptLanguage", "edge.webrtc": "Edge/WebRTC 防泄漏", "edge.application_locale": "Edge/ApplicationLocale",
    };
    const unaligned = Array.isArray(status.degradation) ? status.degradation.map(d => POLICY_SLOT_LABELS[d.slot] || d.slot) : [];
    if (policyHint) {
      if (status.health === "degraded" && unaligned.length > 0) {
        const causes = [...new Set((status.degradation || []).map(d => d.cause))].join("/");
        policyHint.textContent = "这几项浏览器策略没改成，可能是公司或学校在管：" + unaligned.join("、") + (causes ? "（原因：" + (causes === "access_denied" ? "没写进去，可能被安全软件拦住了（比如火绒的注册表防护）。请在安全软件里允许它，再试一次" : causes) + "）" : "");
        policyHint.classList.add("visible", "strong");
      } else if (!keepHint) {
        policyHint.classList.remove("visible", "strong");
      }
    }
    const recover = document.getElementById("btnRecover");
    if (recover) recover.classList.toggle("is-visible", needsRecovery);
  } catch {
    const dot = $("#statusDot"), txt = $("#statusText");
    dot.className = "status-dot off";
    txt.textContent = "无法连接本地服务";
  }
}

// ── 渲染拆分（#89 渲染收敛）：检测结果局部补丁 vs 首次/刷新全量构建 ──
// buildDetectResultHtml：仅生成 score-card + ip-info + signals 片段（detect-done 局部更新用，不重造选择器/按钮）。
function buildDetectResultHtml(data) {
  if (!data) return `<div class="score-card"><div class="score-label">还没有检测。点“重新检测”才会联网检测。</div></div>`;
  const { score, riskLevel, signals, ipIntelligence: ip } = data;
  const sorted = [...signals].sort((a, b) => b.contribution - a.contribution);
  const highCount = signals.filter(s => !s.informational && (s.risk === "high" || s.risk === "critical")).length;

  let html = `
    <div class="score-card">
      <div class="score-value ${scoreClass(score)}">${score}<span class="score-max">/100</span></div>
      <div class="score-label">偏差评分 · ${overallLabel(score, riskLevel)}${highCount > 0 ? ` · ${highCount} 项明显或严重偏差` : ""}</div>
    <div class="score-label">本地信号的加权提示，不是网站通过率；0 分才表示没有发现偏差。</div>
    </div>`;

  if (ip) {
    const ipTypeLabel = ip.ipType === "datacenter" ? '<span class="text-danger">数据中心</span>' : ip.ipType === "residential" ? '<span class="text-success">普通 ISP</span>' : ip.ipType;
    html += `<div class="ip-info"><h3><svg class="icon" aria-hidden="true" viewBox="0 0 24 24"><path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm6.9 9h-3.1a16 16 0 0 0-1.2-5A8 8 0 0 1 18.9 11ZM12 4c.9 1.2 1.6 3 1.8 5h-3.6c.2-2 .9-3.8 1.8-5ZM9.4 6a16 16 0 0 0-1.2 5H5.1A8 8 0 0 1 9.4 6ZM5.1 13h3.1a16 16 0 0 0 1.2 5A8 8 0 0 1 5.1 13ZM12 20c-.9-1.2-1.6-3-1.8-5h3.6c-.2 2-.9 3.8-1.8 5Zm2.6-2a16 16 0 0 0 1.2-5h3.1a8 8 0 0 1-4.3 5Z"/></svg> 网络出口</h3><div class="ip-grid">
      <div class="ip-item"><span>IP:</span> ${esc(ip.ip || "N/A")}</div>
      <div class="ip-item"><span>位置:</span> ${esc([ip.country, ip.city].filter(Boolean).join(" / ") || "N/A")}</div>
      <div class="ip-item"><span>ASN:</span> ${esc(ip.asn || "N/A")}</div>
      <div class="ip-item"><span>类型:</span> ${ipTypeLabel}</div>
      <div class="ip-item"><span>两个来源是否一致：</span> ${ip.multiSourceConsistent ? '<span class="text-success">一致</span>' : '<span class="text-danger">不一致</span>'}</div>
    </div></div>`;
  }

  html += `<div class="signals"><h3>检测信号 (${signals.length})</h3><table><thead><tr><th>检测项</th><th>当前值</th><th>偏差</th><th>分值</th></tr></thead><tbody>`;
  for (const s of sorted) {
    const val = esc(s.value && s.value.length > 30 ? s.value.slice(0, 30) + "..." : (s.value || "N/A"));
    html += `<tr><td>${s.label}</td><td class="signal-value">${val}</td><td><span class="risk-badge risk-${deviationOf(s).tone}">${deviationOf(s).text}</span></td><td class="contrib ${s.contribution > 0 ? "contrib-nonzero" : "contrib-zero"}">${s.contribution > 0 ? "+" + s.contribution : "+0"}</td></tr>`;
  }
  html += `</tbody></table></div>`;
  return html;
}

function recommendationsFragment(recommendations) {
  if (!Array.isArray(recommendations) || recommendations.length === 0) return "";
  let html = `<h3>对齐建议</h3><ul>`;
  for (const r of recommendations) html += `<li>${esc(plainAdvice(r))}</li>`;
  html += `</ul>`;
  return html;
}

function buildAlignmentReportMarkdown(response, status) {
  const when = new Date().toLocaleString("zh-CN", { hour12: false });
  const code = response.region || "";
  const targetLabel = code && code !== "auto" ? `${REGION_LABELS[code] || code}（${code}）` : "自动（未解析）";
  const riskText = overallLabel(response.score, response.riskLevel);
  const lines = [
    "# 环境特征对齐器 对齐结果报告", "",
    `- 生成时间：${when}`,
    `- 本次比对目标：${targetLabel}`,
    `- 偏差评分：${response.score}/100（${riskText}）`
  ];
  if (status) {
    lines.push(`- 当前模式：${statusLabel(status)}`);
    if (status.target?.region) lines.push(`- 当前已对齐地区：${REGION_LABELS[status.target.region] || status.target.region}`);
  }
  if (response.ipIntelligence) {
    const ip = response.ipIntelligence;
    lines.push(`- 出口：${ip.ip || "未知"} | ${[ip.country, ip.region, ip.city].filter(Boolean).join(" / ") || "位置未知"} | ${ip.timezone || "时区未知"}`);
  }
  const cell = (value) => String(value ?? "").replace(/\|/g, "\\|").replace(/\r?\n/g, " ");
  lines.push("", "## 检查项", "", "| 检查项 | 当前值 | 偏差等级 | 分值 |", "| --- | --- | --- | --- |");
  const sorted = [...(response.signals || [])].sort((a, b) => b.contribution - a.contribution);
  for (const s of sorted) {
    lines.push(`| ${cell(s.label)} | ${cell(s.value || "N/A")} | ${deviationOf(s).text} | ${s.contribution} |`);
  }
  lines.push("", "## 对齐建议", "");
  if (response.recommendations?.length) for (const r of response.recommendations) lines.push(`- ${plainAdvice(r)}`);
  else lines.push("- 暂无建议");
  return lines.join("\n") + "\n";
}

async function showAlignmentReport() {
  let status = null;
  try { const res = await fetch("/api/status"); if (res.ok) status = await res.json(); } catch {}
  if (status?.busy === "fix") { showToast(BUSY_MESSAGE); return; }
  if (!lastDetectResponse) { showToast("还没有检测结果，请先点“重新检测”"); return; }
  lastAlignmentReportMarkdown = buildAlignmentReportMarkdown(lastDetectResponse, status);
  const panel = document.getElementById("reportPanel");
  const text = document.getElementById("reportText");
  if (!panel || !text) return;
  text.textContent = lastAlignmentReportMarkdown;
  panel.hidden = false;
  panel.scrollIntoView({ block: "nearest" });
}

function downloadAlignmentReport() {
  if (!lastAlignmentReportMarkdown) { showToast("请先点“对齐结果报告”生成报告"); return; }
  const blob = new Blob([lastAlignmentReportMarkdown], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `环境特征对齐器-对齐结果-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.md`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// renderFullContent：首次绘制/刷新后的全量构建（含选择器、按钮、网络说明与对齐建议容器）。
function renderFullContent(data) {
  const recommendations = data?.recommendations;
  // 重建前保存用户已选地区（#detectResult 存在时才有可读的 select；刷新后由 userPickedRegion 兜底）
  const prevSel = document.getElementById("regionSelect");
  const savedRegion = userPickedRegion !== null ? userPickedRegion : (prevSel ? (prevSel.value || null) : null);

  // 操作区放最上面，检测结果再长也不会把它挤下去
  let html = "";

  html += `<div class="region-select">
    <label for="regionSelect"><svg class="icon" aria-hidden="true" viewBox="0 0 24 24"><path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm6.9 9h-3.1a16 16 0 0 0-1.2-5A8 8 0 0 1 18.9 11ZM12 4c.9 1.2 1.6 3 1.8 5h-3.6c.2-2 .9-3.8 1.8-5ZM9.4 6a16 16 0 0 0-1.2 5H5.1A8 8 0 0 1 9.4 6ZM5.1 13h3.1a16 16 0 0 0 1.2 5A8 8 0 0 1 5.1 13ZM12 20c-.9-1.2-1.6-3-1.8-5h3.6c-.2 2-.9 3.8-1.8 5Zm2.6-2a16 16 0 0 0 1.2-5h3.1a8 8 0 0 1-4.3 5Z"/></svg> 目标地区</label>
    <label for="regionSelect" class="visually-hidden">目标地区</label>
    <select id="regionSelect" aria-label="目标地区"><option value="us">美国</option></select>
    ${helpButton("region").outerHTML}
    <span class="region-hint" id="regionHint">上次的操作没有做完，请先点“继续恢复”</span>
  </div>`;

  html += `<fieldset class="template-box" id="templateBox"><legend>模板</legend>
    <p class="alignment-core"><strong>想对齐，至少一起勾这 4 项：</strong>系统时区、环境变量、浏览器策略、区域格式。漏了其中一项，检测结果容易显示“没对齐”；其他项目可按需选择。</p>
    <div id="templateList" role="radiogroup" aria-label="模板"></div>
    <div class="template-tools">
      <button class="btn btn-off btn-small" id="btnTemplateNew">以它为蓝本新建</button>
      <button class="btn btn-off btn-small" id="btnTemplateEdit">修改</button>
      <button class="btn btn-off btn-small" id="btnTemplateDefault">设为默认</button>
      <button class="btn btn-off btn-small" id="btnTemplateUp">上移</button>
      <button class="btn btn-off btn-small" id="btnTemplateDown">下移</button>
      <button class="btn btn-off btn-small" id="btnTemplateDelete">删除</button>
      ${helpButton("templates").outerHTML}
    </div>
    <p class="browser-limit-note" role="note"><strong>${BROWSER_LIMIT_TEXT}</strong></p>
    <details class="item-help"><summary>为什么只管 Chrome 和 Edge？</summary><p>${BROWSER_LIMIT_REASON}</p></details>
    <details class="item-help"><summary>这些项目各改了什么？</summary>${Object.values(ITEMS).map(item => `<p><b>${item.label}</b>：${item.plain}</p>`).join("")}<p>模板存在 %APPDATA%\\envalign\\templates 里，平时在这里点按钮就行，不用进文件夹。</p></details>
  </fieldset>`;

  html += `<div class="actions">
    <button class="btn btn-on" id="btnOn"><svg class="icon" aria-hidden="true" viewBox="0 0 24 24"><path d="M12 2 4 5v6c0 5 3.4 9.7 8 11 4.6-1.3 8-6 8-11V5l-8-3Z"/></svg> 启动</button>
    <button class="btn btn-off" id="btnPreview">先看看会改什么</button>
    <button class="btn btn-off" id="btnOff"><svg class="icon" aria-hidden="true" viewBox="0 0 24 24"><path d="M3 11 12 4l9 7v8h-6v-5H9v5H3v-8Zm9-4.4L6 11v5h1v-5h10v5h1v-5l-7-4.4Z"/></svg> 还原日常配置</button>
    <button class="btn btn-off" id="btnRecover">继续恢复</button>
    <button class="btn btn-refresh" id="btnRefresh">重新检测</button>
    <button class="btn btn-off" id="btnReport">对齐结果报告</button>
    <button class="btn btn-off" id="btnNodeCheck">节点体检（外部网站）</button>
    ${helpButton("actions").outerHTML}
  </div>`;

  html += `<div class="effect-note"><p>卸载前请先点“还原日常配置”。打开软件会自动检测一次；软件开着时，每隔约 30 秒会联网查一次出口 IP。</p><details class="item-help"><summary>联网详细说明</summary><p>打开软件自动检测时，会连 ipwho.is 和 ipinfo.io 查出口 IP，并用系统 DNS 查 api.anthropic.com。软件开着时，每隔约 30 秒也会连 ipwho.is 和 ipinfo.io，看出口 IP 变没变，查到的不保存。点“重新检测”、启动或还原成功后自动复测也会连；目标地区选“自动”时，启动和预览也会连。这两个 IP 网站能看到你的出口 IP，DNS 服务能看到这次查询。</p><p class="network-note">VPN、路由器、网卡、DNS、hosts 和 DoH，软件只检查、只提醒，不会改。</p></details></div>`;

  html += nodeCheckSuccessHtml();
  html += `<div id="detectResult">${buildDetectResultHtml(data)}</div>`;
  html += `<div class="recommendations" id="detectRecs"${recommendations && recommendations.length > 0 ? "" : " hidden"}>${recommendationsFragment(recommendations)}</div>`;
  html += `<section class="report-panel" id="reportPanel" hidden><div class="report-head"><h3>对齐结果报告</h3><button class="btn btn-off report-download" id="btnReportDownload">下载 Markdown</button></div><pre class="report-text" id="reportText"></pre></section>`;
  html += nodeCheckPanelHtml();

  $("#content").innerHTML = html;
  document.getElementById("btnOn")?.addEventListener("click", persistOn);
  document.getElementById("btnOff")?.addEventListener("click", persistOff);
  document.getElementById("btnRecover")?.addEventListener("click", persistRecover);
  document.getElementById("btnRefresh")?.addEventListener("click", () => refresh(true));
  document.getElementById("btnPreview")?.addEventListener("click", showPreview);
  document.getElementById("btnReport")?.addEventListener("click", showAlignmentReport);
  document.getElementById("btnReportDownload")?.addEventListener("click", downloadAlignmentReport);
  bindNodeCheckActions();
  document.getElementById("btnTemplateNew")?.addEventListener("click", () => editTemplate(selectedTemplate(), true));
  document.getElementById("btnTemplateEdit")?.addEventListener("click", () => editTemplate(selectedTemplate(), false));
  document.getElementById("btnTemplateDelete")?.addEventListener("click", deleteTemplate);
  document.getElementById("btnTemplateDefault")?.addEventListener("click", () => templateAction("default", t => `以后打开软件，先选中“${t.name}”`));
  document.getElementById("btnTemplateUp")?.addEventListener("click", () => templateAction("up"));
  document.getElementById("btnTemplateDown")?.addEventListener("click", () => templateAction("down"));
  renderTemplates();
  trackRegionPick();
  // #89 渲染收敛：用户选择保留——loadRegions 填入选项后再恢复 savedRegion（否则无对应 option 会置空）。
  // regions 已缓存（一次会话一次请求），status 仅首次构建时同步一次。
  loadRegions().then(() => {
    const sel = document.getElementById("regionSelect");
    if (sel && savedRegion) sel.value = savedRegion;
    loadStatus().then(() => {
      if (!initialCheckStarted) { initialCheckStarted = true; startCheck(); }
    });
  });
}

// renderDetectResult：detect-done 局部补丁，仅替换 score/ip/signals 与对齐建议容器，
// 不重建选择器与按钮，也不再重拉 /api/regions、/api/status（regions 已缓存，status 被纯检测不变）。
function renderDetectResult(data, scroll = false) {
  if (!document.getElementById("detectResult")) { renderFullContent(data); return; }
  const box = document.getElementById("detectResult");
  box.innerHTML = buildDetectResultHtml(data);
  const recs = document.getElementById("detectRecs");
  const recsHtml = recommendationsFragment(data.recommendations);
  if (recs) {
    recs.innerHTML = recsHtml || "";
    recs.hidden = !recsHtml;
  }
  if (scroll) box.scrollIntoView({ block: "start", behavior: "smooth" });
}

// ── “？”按键：点一下出解释，再点一下收起。模板那一条在原地换成解释，其他的在下面展开 ──（要紧的话仍直接写在界面上）
// 每一条：[按钮或选项的编号, 上面写的字, 解释]。现在看不见的按钮不解释。
const HELP = {
  header: [
    ["btnGuide", "使用引导", "从头看一遍怎么用，也能只挑一块看。"],
    ["btnProblem", "遇到问题？有想法？", "写下来，能附截图、视频和任何文件。只存在你的电脑上。"],
    ["btnFeedbackFolder", "打开反馈文件夹", "打开桌面上的“问题和创意反馈”，存过的都在里面。"],
    ["btnTheme", "亮色、暗色", "换界面的颜色，下次打开还是这个。"],
    ["helpRow", "问号说明", "绿色：显示这些问号。灰色：全部收起来。"],
  ],
  switches: [
    ["remindRow", "提醒还原", "没还原就退出、开满 3 天没还原、还原后还有没还原好的，要不要弹窗提醒你。"],
    ["backgroundRow", "后台运行", "绿色：点 × 后留在右下角托盘。灰色：点 × 就关掉软件。最小化窗口（或双击底部任务栏图标）也留在托盘；若未还原时点 × 弹出提醒，也可以选“留在后台（缩到托盘）”。左键点图标恢复窗口，右键有启动、还原、重新检测等菜单。"],
  ],
  region: [["regionSelect", "目标地区", "想让电脑看起来在哪个地区。选“自动”会联网查你的出口 IP。"]],
  templates: [
    ["btnTemplateNew", "以它为蓝本新建", "照着选中的模板改一份，另起名字存下来，原来的不变。"],
    ["btnTemplateEdit", "修改", "改这个模板的名字和勾选的项目。"],
    ["btnTemplateDefault", "设为默认", "以后打开软件，自动选中它。"],
    ["btnTemplateUp", "上移、下移", "换它在列表里的位置。"],
    ["btnTemplateDelete", "删除", "只删这个模板，电脑设置不变。"],
  ],
  actions: [
    ["btnOn", "启动", "按选中的模板和地区改设置。第一次会先备份原来的。"],
    ["btnPreview", "先看看会改什么", "列出现在是什么、会改成什么。只看，不改。"],
    ["btnOff", "还原日常配置", "把改过的设置换回原来的样子。"],
    ["btnRecover", "继续恢复", "上次停在半路，点它接着做完。"],
    ["btnRefresh", "重新检测", "联网查一次出口 IP，看电脑设置和它对不对得上。不改设置。"],
    ["btnReport", "对齐结果报告", "把检测结果整理成一页文字，能下载。"],
  ],
  fonts: [["btnFontsRestore", "还原中文字体", "把以前移走的中文字体放回来。"]],
  form: [
    [null, "单独打开", "变成一个小窗口，能拖到桌面任何位置。写的字和附件会带过去。"],
    [null, "放大", "铺满整个软件窗口，再点变回来。"],
    [null, "添加文件", "什么格式都行，能一次选好几个。"],
    [null, "复制说明", "把填的字复制下来，能直接粘贴发给别人。"],
  ],
};
const ITEM_HELP = {
  timezone: "改电脑的时钟所在地，右下角会变成那边的时间。",
  environment: "改三条平时看不见的设置，有些软件靠它们判断时间和语言。",
  browser: "改 Chrome 和 Edge 的首选语言和网页通话的联网方式，重启浏览器才生效。",
  languages: "在语言列表最后加上那边的语言，中文和中文输入法都留着。",
  only_language: "语言列表里只留那边的语言，期间可能打不了中文，还原后会回来。",
  formats: "改日期、时间、数字、货币的写法，以及“国家或地区”。",
};
function helpLines(key) {
  if (key.startsWith("template:")) {
    const t = templateOf(key.slice("template:".length));
    return t ? [...shownItems(t.items).map(id => [ITEMS[id].label, ITEM_HELP[id]]), ["想看详细的", "点模板下面的“这些项目各改了什么？”。"]] : [];
  }
  const onPage = [...document.querySelectorAll("dialog button")].map(b => b.textContent);
  return HELP[key].filter(([id, name]) => (id ? document.getElementById(id)?.offsetParent : onPage.includes(name) || name === "放大" && onPage.includes("缩小"))).map(([, name, text]) => [name, text]);
}
let openHelp = null;
let helpBox = null;
function helpButton(key) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "help";
  button.textContent = "?";
  button.dataset.help = key;
  button.setAttribute("aria-label", "说明");
  button.setAttribute("aria-expanded", String(openHelp === key));
  return button;
}
function closeHelp() {
  openHelp = null;
  helpBox?.remove();
  syncHelp();
}
/** 列表重画以后，解释和问号的样子要跟上；问号没了，解释也收起。 */
function syncHelp() {
  const buttons = [...document.querySelectorAll("[data-help]")], open = buttons.find(b => b.dataset.help === openHelp);
  if (openHelp && !open) return closeHelp();
  if (open && !helpBox.isConnected) placeHelp(open);
  for (const b of buttons) b.setAttribute("aria-expanded", String(b === open));
}
/** 模板那一条：原地把“改：……”换成解释，收起时换回来。一排按钮：在按钮下面展开。都不盖住别的。 */
function placeHelp(button) {
  const row = button.closest(".template-row");
  if (row) row.querySelector("span").append(helpBox);
  else button.closest("header, .status-bar, .region-select, .template-tools, .actions, .inline-actions, .problem-tools").after(helpBox);
}
function showHelp(button) {
  const lines = helpLines(button.dataset.help);
  if (!helpBox) {
    helpBox = document.createElement("div");
    helpBox.id = "help";
    helpBox.setAttribute("role", "status");
    helpBox.addEventListener("click", (e) => e.preventDefault()); // 点解释，不会顺手选中这个模板
  }
  const shut = document.createElement("button");
  shut.type = "button";
  shut.className = "help-close";
  shut.textContent = "×";
  shut.setAttribute("aria-label", "关闭说明");
  shut.addEventListener("click", closeHelp);
  helpBox.replaceChildren(shut, ...lines.map(([name, text]) => {
    const line = document.createElement("p"), head = document.createElement("b");
    head.textContent = `${name}：`;
    line.append(head, text);
    return line;
  }));
  const before = button.getBoundingClientRect().top;
  openHelp = button.dataset.help;
  placeHelp(button);
  syncHelp();
  // 上面收起一条时，问号会跟着往上跑；滚回去，让它还在鼠标底下
  if (!button.closest("dialog")) scrollBy(0, button.getBoundingClientRect().top - before);
  helpBox.scrollIntoView({ block: "nearest" });
}
document.addEventListener("click", (e) => {
  const button = e.target instanceof Element && e.target.closest("[data-help]");
  if (!button) return;
  e.preventDefault();
  if (openHelp === button.dataset.help) closeHelp(); else showHelp(button);
});
document.addEventListener("close", () => setTimeout(syncHelp), true);
const helpSwitch = document.getElementById("helpSwitch");
/** 亮色、暗色：按钮上写的是点了会换成哪种。 */
function showTheme() {
  document.documentElement.dataset.theme = book.dark ? "dark" : "light";
  const button = document.getElementById("btnTheme");
  button.textContent = book.dark ? "亮色" : "暗色";
  button.title = book.dark ? "换成亮色" : "换成暗色";
}
document.getElementById("btnTheme").addEventListener("click", async () => {
  const error = await changeTemplates({ action: "dark", id: book.dark ? "off" : "on" });
  showTheme();
  if (error) showToast(`没有存成：${error}`);
});
/** “问号说明”开关：关掉以后，所有问号都不显示。 */
function showHelpSwitch() {
  showTheme();
  helpSwitch.checked = !book.helpOff;
  document.getElementById("helpText").textContent = book.helpOff ? "问号说明：关" : "问号说明：开";
  document.body.classList.toggle("help-off", book.helpOff === true);
  if (book.helpOff && openHelp) closeHelp();
}
helpSwitch.addEventListener("change", async () => {
  const on = helpSwitch.checked, error = await changeTemplates({ action: "help", id: on ? "on" : "off" });
  showHelpSwitch();
  if (error) showToast(`没有存成：${error}`);
  else showToast(on ? "问号都显示出来了，点一下就有解释" : "问号都收起来了。想要时，再点这个开关", true);
});

loadStatus();
document.getElementById("btnFontsRestore")?.addEventListener("click", fontsRestore);
document.getElementById("btnGuide")?.addEventListener("click", () => showGuide(true));
document.getElementById("btnProblem")?.addEventListener("click", () => reportProblem());
document.getElementById("btnFeedbackFolder")?.addEventListener("click", openFeedbackFolder);
loadFontsStatus();
loadHistory();
renderFullContent(null);
if (FORM_ONLY) {
  runFormWindow();
  readJson("/api/templates").then(saved => { book = saved; showHelpSwitch(); }, () => {});
}
else {
  loadTemplates();
  startEgressWatch();
  setTimeout(remindRestore, 5000);
  setInterval(remindRestore, 3600000);
}
