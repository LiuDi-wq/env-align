import { parsePolicy,readText } from "./browser-policy-files.mjs";
import fs from "node:fs/promises";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { randomUUID } from "node:crypto";
import {
  createFileMutationCoordinator, defaultPersistRoot, getTargetRegion, withPersistTransactionLock
} from "./chunk-FWUSOEWI.js";
import { openFirefoxPolicyTransaction } from "./firefox-transaction.mjs";
import { firefoxWebPolicy, firefoxRtcPolicy } from "./firefox-extra-policies.mjs";
import { firefoxLanguageAvailability } from "./firefox-language-availability.mjs";

const exec = promisify(execFile);
const coordinator = createFileMutationCoordinator();
const comparison = file => process.platform === "win32" ? file.toLowerCase() : file;

async function maybeStat(file) {
  try { return await fs.lstat(file); }
  catch (error) { if (error.code === "ENOENT") return null; throw error; }
}

export async function locateFirefox(roots) {
  const found = new Map();
  for (const root of roots.filter(Boolean)) {
    if (!path.isAbsolute(root) || (process.platform === "win32" && !/^[a-z]:\\/i.test(root))) continue;
    const appDir = path.resolve(root, "Mozilla Firefox");
    const executable = path.join(appDir, "firefox.exe");
    const stat = await maybeStat(executable);
    if (!stat) continue;
    if (!stat.isFile() || comparison(await fs.realpath(executable)) !== comparison(executable)) {
      throw Error("Firefox 安装路径包含重定向");
    }
    const distribution = path.join(appDir, "distribution");
    const distInfo = await maybeStat(distribution);
    if (distInfo && (!distInfo.isDirectory() || comparison(await fs.realpath(distribution)) !== comparison(distribution))) {
      throw Error("Firefox 策略目录包含重定向");
    }
    const policyFile = path.join(distribution, "policies.json");
    const policy = await maybeStat(policyFile);
    if (policy && (!policy.isFile() || policy.size > 1024 * 1024)) throw Error("无法安全读取 Firefox 策略文件");
    found.set(comparison(policyFile), policyFile);
  }
  return [...found.values()];
}

export async function hasFirefoxGroupPolicy() {
  const script = "$ErrorActionPreference='Stop';$p='Software\\Policies\\Mozilla\\Firefox';" +
    "foreach($hive in 'CurrentUser','LocalMachine'){foreach($view in 'Registry32','Registry64'){" +
    "$base=[Microsoft.Win32.RegistryKey]::OpenBaseKey($hive,$view);try{" +
    "$key=$base.OpenSubKey($p,$false);if($key){try{if($key.ValueCount -or $key.SubKeyCount){'present';exit}}finally{$key.Dispose()}}" +
    "}finally{$base.Dispose()}}};'absent'";
  const shell = path.join(process.env.SystemRoot || "C:\\Windows","System32","WindowsPowerShell","v1.0","powershell.exe");
  const {stdout} = await exec(shell, ["-NoLogo","-NoProfile","-NonInteractive","-Command",script], {
    encoding:"utf8", windowsHide:true, timeout:7000
  });
  if (stdout.trim() === "present") return true;
  if (stdout.trim() === "absent") return false;
  throw Error("无法确认 Firefox 的组策略");
}

export function createInstalledFirefoxAdapter({
  roots = [process.env.ProgramFiles, process.env["ProgramFiles(x86)"], process.env.LOCALAPPDATA],
  stateRoot = path.join(defaultPersistRoot(), "firefox"),
  readGroupPolicy = hasFirefoxGroupPolicy,
  readLanguageAvailability = firefoxLanguageAvailability,
} = {}) {
  const marker = path.join(stateRoot,"active-policy.json");
  const transactionRoot = path.join(stateRoot,"journal");
  const locked = (action, fn) => withPersistTransactionLock(stateRoot,coordinator,action,fn);
  const extraPolicies = {web:firefoxWebPolicy,webrtc:firefoxRtcPolicy};
  function transaction(policyFile,item = "locale") {
    const strategy = extraPolicies[item];
    return openFirefoxPolicyTransaction(policyFile,{stateRoot:transactionRoot,item,
      ...(strategy ? {planPolicy:strategy.plan,restorePolicy:strategy.restore} : {})});
  }
  async function hasItemRestore(item) {
    const file = await readMarker();
    return file ? transaction(file,item).hasRestore() : false;
  }
  async function clearMarkerIfFinished(file) {
    const journals = await Promise.all(["locale","web","webrtc"].map(item=>transaction(file,item).hasRestore()));
    if (!journals.some(Boolean)) await fs.unlink(marker);
  }

  async function readMarker() {
    try {
      const active = JSON.parse(await fs.readFile(marker,"utf8"));
      if (typeof active?.file !== "string") throw Error("Firefox 备份位置损坏");
      return active.file;
    } catch (error) {
      if (error.code === "ENOENT") return null;
      throw error;
    }
  }

  async function saveMarker(file) {
    const temp = path.join(stateRoot,"firefox-" + randomUUID() + ".tmp");
    try {
      const stream = await fs.open(temp,"wx");
      try {
        await stream.writeFile(JSON.stringify({file}),"utf8");
        await stream.sync();
      } finally { await stream.close(); }
      await fs.rename(temp,marker);
    } finally {
      await fs.unlink(temp).catch(error=>{if(error.code!=="ENOENT")throw error});
    }
  }

  async function operateRestore(method, revision, item = "locale") {
    const active=await readMarker();
    if(!active) return method==="forcePreview" ? null : {state:"nothing_to_restore"};
    return locked("persist.recover",async()=>{
      const file=await readMarker();
      if(!file) return method==="forcePreview" ? null : {state:"nothing_to_restore"};
      const candidates=await locateFirefox(roots);
      if(!candidates.some(candidate=>comparison(candidate)===comparison(file))) {
        return method==="forcePreview" ? null : {state:"restore_pending",reason:"原 Firefox 安装位置不可用，备份仍保留"};
      }
      if(method==="restore" && revision && await transaction(file,item).hasRestore()){
        if(await readGroupPolicy())return {state:"kept",reason:"Firefox 已由组策略管理"};
        const lang=revision.language??revision.source;
        if(item==="locale" && lang && await readLanguageAvailability(path.dirname(path.dirname(file)),lang)==="missing")
          return {state:"missing_language_pack",reason:"缺少模板指定的 Firefox 界面语言包。请添加语言后重试，或还原原值。"};
      }
      const outcome=await transaction(file,item)[method](revision);
      if (["restored","nothing_to_restore"].includes(outcome?.state)) await clearMarkerIfFinished(file);
      if (item==="locale" && method==="restore" && outcome?.state==="kept") {
        try { return {...outcome,canForce:!!(await transaction(file).forcePreview())?.revision}; }
        catch { return {...outcome,canForce:false}; }
      }
      return outcome;
    });
  }

  function apply(target, replaceRevision, item = "locale") {
      return locked("persist.browser-policy", async () => {
        const active = await readMarker();
        const candidates = await locateFirefox(roots);
        if (!candidates.length) return {state:"unavailable",reason:"没有找到受支持路径下的 Firefox 安装"};
        if (candidates.length !== 1) return {state:"conflict",reason:"找到多个 Firefox 安装，暂未选择写入位置"};
        const file = candidates[0];
        if (active && comparison(file) !== comparison(active)) return {state:"restore_pending",reason:"Firefox 安装位置已改变"};
        if (await readGroupPolicy()) return {state:"conflict",reason:"Firefox 由 Windows 组策略管理"};
        const language = getTargetRegion(target.region).lang;
        if (item==="locale" && await readLanguageAvailability(path.dirname(path.dirname(file)),language)==="missing") {
          const locale=language.split(".")[0].replaceAll("_","-");
          const name=new Intl.DisplayNames(["zh-CN"],{type:"language"}).of(locale);
          return {state:"missing_language_pack",reason:`还缺${name}界面语言包。请在 Firefox 地址栏打开 about:preferences#languages，在「浏览器语言」里添加语言，下载完成并重开 Firefox 后，再点一次对齐。`};
        }
        if (!active) await saveMarker(file);
        try {
          await fs.mkdir(path.dirname(file));
        } catch (error) {
          if (error.code !== "EEXIST") {
            if (!active) await fs.unlink(marker);
            return {state:"unavailable",reason:"无法创建 Firefox 策略目录"};
          }
        }
        const outcome = await transaction(file,item).apply(language, replaceRevision);
        if (["conflict","unread","unchanged","changed_before_apply"].includes(outcome.state)) {
          await clearMarkerIfFinished(file);
        }
        return outcome;
      });
  }
  const extras = Object.fromEntries(Object.keys(extraPolicies).map(item=>[item,{
    apply:target=>apply(target,null,item),
    restore:choice=>operateRestore("restore",choice,item),
    hasRestore:()=>hasItemRestore(item),
  }]));
  return {
    async snapshotItems(){
      const files=await locateFirefox(roots);
      if(files.length!==1 || await readGroupPolicy())return {};
      const doc=parsePolicy(await readText(files[0]));
      const pref=doc.policies?.Preferences??{};
      const result={};
      for(const [key,name,status] of [["application_locale","intl.locale.requested","default"],["accept_language","intl.accept_languages","locked"]]){
        if(key==="application_locale"&&Object.hasOwn(doc.policies??{},"RequestedLocales"))continue;
        if(!Object.hasOwn(pref,name))result[key]=null;
        else if(pref[name]?.Status===status && typeof pref[name].Value==="string" && Object.keys(pref[name]).length===2)result[key]=pref[name].Value;
      }
      const keys=Object.keys(firefoxRtcPolicy.plan({},"").backup.expected);
      if(keys.every(k=>!Object.hasOwn(pref,k)))result.webrtc=null;
      else if(keys.every(k=>pref[k]?.Value===true && pref[k]?.Status==="locked" && Object.keys(pref[k]).length===2))result.webrtc="限制直连";
      return result;
    },
    async available() {
      return (await locateFirefox(roots)).length > 0;
    },
    hasRestore:()=>hasItemRestore("locale"),
    ...extras,
    apply,
    async forcePreview() {
      return operateRestore("forcePreview");
    },
    async forceRestore(revision) {
      return operateRestore("forceRestore",revision);
    },
    async restore(choice) {
      return operateRestore("restore",choice);
    }
  };
}


