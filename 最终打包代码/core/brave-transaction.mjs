import fs from "node:fs/promises";
import path from "node:path";
import { createFileMutationCoordinator, withPersistTransactionLock } from "./chunk-FWUSOEWI.js";
import { readText, replaceFile } from "./browser-policy-files.mjs";
import { planBraveLocale, planBraveLocaleRestore, planBraveWebRtc, planEdgeLanguages } from "./brave-policy.mjs";
import { planBraveLanguageList, planBraveLanguageListRestore, sameBraveLanguageList, validateBraveLanguageList, matchesBraveListProgress } from "./brave-language-list.mjs";

const coordinator = createFileMutationCoordinator();
const locale = {
  file:"brave-application-locale.json",apply:planBraveLocale,restore:planBraveLocaleRestore,
  valid:value => value === null || value?.type === "REG_SZ" && typeof value.value === "string",
  same:(actual,expected)=> expected===null ? actual===null :
    actual?.type===expected.type && actual?.value===expected.value
};
const languages = {
  file:"brave-forced-languages.json",apply:planBraveLanguageList,restore:planBraveLanguageListRestore,
  valid:validateBraveLanguageList,same:sameBraveLanguageList,progress:matchesBraveListProgress,
};
const policies = {
  application_locale:locale,
  forced_languages:languages,
  edge_languages:{...locale,file:"edge-preferred-languages.json",apply:planEdgeLanguages,
    restore:(current,backup)=>planBraveLocaleRestore(current,backup,"edge.web_languages")},
  webrtc:{ ...locale, file:"brave-webrtc.json", apply:planBraveWebRtc,
    restore:(current,backup)=>planBraveLocaleRestore(current,backup,"brave.webrtc") },
};

export function openBravePolicyTransaction({root,registry,onPrepared,policy="application_locale"}) {
  if(!Object.hasOwn(policies,policy))throw new Error("Brave 策略项目无效");
  const spec=policies[policy];
  const journal = path.join(root,spec.file);
  function validBackup(value) {
    return !!value && spec.valid(value.original) && spec.valid(value.written) && value.written !== null;
  }
  function serialize(cell){
    if(!spec.valid(cell))return undefined;
    if(cell===null)return null;
    return spec===languages?cell.values.map(row=>row.value):cell.value;
  }
  function templateValue(choice){
    if(choice.mode==="unset" || choice.source===null)return null;
    if(Object.hasOwn(choice,"source")){
      const v=choice.source;
      const cell=spec===languages?{hasSubkeys:false,values:Array.isArray(v)?v.map((value,i)=>({name:String(i+1),type:"REG_SZ",value})):null}:{type:"REG_SZ",value:v};
      if(!spec.valid(cell))throw Error("模板中的浏览器设置无效");
      return cell;
    }
    if(!choice.language)throw Error("无效的浏览器语言");
    const plan=spec.apply({machine:null,user:null},choice.language);
    if(plan.state!=="ready")throw Error("浏览器不支持此语言");
    return plan.backup.written;
  }
  async function load() {
    const text = await readText(journal);
    if (text === null) return null;
    const data = JSON.parse(text);
    if (data.version !== 1 || !validBackup(data.backup) || (data.previous !== undefined && !validBackup(data.previous)) ||
        (data.pending !== undefined && (!spec.progress || !data.pending ||
          !["apply","restore"].includes(data.pending.action) || !spec.valid(data.pending.from) || !spec.valid(data.pending.to)))) {
      throw Error("Brave 备份无法读取");
    }
    return data;
  }
  const save = data => replaceFile(journal, JSON.stringify(data));
  function lock(operation,work) {
    return withPersistTransactionLock(root,coordinator,operation,work);
  }

  return {
    async snapshot(){
      const {machine,user}=await registry.read();
      return machine===null?serialize(user):undefined;
    },
    async hasRestore() { return !!await load(); },
    apply(language, revision) {
      return lock("persist.browser-policy",async()=>{
        const current = await registry.read();
        const prior = await load();
        if(prior?.pending)return {state:"restore_pending",reason:"Brave 的上次列表操作没有完成"};
        const plan = spec.apply(current,language,revision,prior?.backup);
        if (plan.state !== "ready") return plan;
        const pending=spec.progress ? {action:"apply",from:current.user,to:plan.backup.written} : undefined;
        await save({version:1,backup:plan.backup,...(prior ? {previous:prior.backup} : {}),...(pending ? {pending} : {})});
        await onPrepared?.();
        const changed = await registry.compareAndWrite(current.user,plan.backup.written,{checkMachine:true});
        if (!changed) {
          if (prior) await save(prior);
          else await fs.unlink(journal);
          return {state:"changed_before_apply"};
        }
        const observed = await registry.read();
        if (!spec.same(observed.user,plan.backup.written)) {
          return {state:"failed_unsure",reason:"回读未确认 Brave 策略写入"};
        }
        if (prior || pending) await save({version:1,backup:plan.backup});
        return {state:"written"};
      });
    },
    restore(choice) {
      return lock("persist.recover",async()=>{
        const prior = await load();
        if (!prior) return {state:"nothing_to_restore"};
        const {user,machine} = await registry.read();
        if(prior.pending?.action==="restore" && spec.same(user,prior.pending.to)){
          await fs.unlink(journal);
          return {state:"restored"};
        }
        if(prior.pending)choice=undefined;
        let plan = spec.restore(user,prior.backup);
        if (plan.state === "kept" && prior.previous) plan = spec.restore(user,prior.previous);
        if (prior.pending && spec.progress(user,prior.pending.from,prior.pending.to) && plan.state === "kept") {
          plan={state:"ready",value:prior.backup.original};
        }
        if (plan.state === "restored") {
          await fs.unlink(journal);
          return plan;
        }
        if (plan.state !== "ready") return plan;
        if(choice?.mode==="current"){
          await fs.unlink(journal);
          return {state:"restored",reason:"按模板沿用当前设置"};
        }
        if(choice){
          if(machine!==null)return {state:"kept",reason:"计算机策略已接管"};
          plan.value=templateValue(choice);
        }else if(prior.pending?.action==="restore" && spec.progress(user,prior.pending.from,prior.pending.to)){
          plan.value=prior.pending.to;
        }
        if(spec.same(user,plan.value)){await fs.unlink(journal);return {state:"restored"};}
        if (spec.progress) await save({...prior,pending:{action:"restore",from:user,to:plan.value}});
        if (!await registry.compareAndWrite(user,plan.value,{checkMachine:!!choice})) {
          if (spec.progress) await save(prior);
          return {state:"kept"};
        }
        const observed = await registry.read();
        if (!spec.same(observed.user,plan.value)) {
          return {state:"restore_pending",reason:"回读未确认 Brave 策略已还原"};
        }
        await fs.unlink(journal);
        return {state:"restored"};
      });
    }
  };
}
