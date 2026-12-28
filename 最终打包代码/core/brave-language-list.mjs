import { createHash } from "node:crypto";

const slot = "brave.forced_languages";

function tag(value) {
  if (typeof value!=="string") return null;
  try {
    return Intl.getCanonicalLocales(value.split(".")[0].replaceAll("_","-"))[0] ?? null;
  } catch { return null; }
}

export function validateBraveLanguageList(value) {
  if (value===null) return true;
  if (!value || value.hasSubkeys!==false || !Array.isArray(value.values)) return false;
  if (value.values.length>64) return false;
  return value.values.every((row,index)=>
    row?.name===String(index+1) && row.type==="REG_SZ" && !!tag(row.value));
}

function languages(entries) {
  return entries.values.map(row=>row.value);
}

function fingerprint(value) {
  const ordered=value===null ? null : value.values.map(row=>[row.name,row.type,row.value]);
  return createHash("sha256").update(JSON.stringify([slot,ordered])).digest("hex");
}

function chosenList(list) {
  return {hasSubkeys:false,values:list.map((value,index)=>({name:String(index+1),type:"REG_SZ",value}))};
}

export function planBraveLanguageList({machine,user}, target, approvedRevision, lastApplied) {
  if (machine===undefined || !validateBraveLanguageList(user)) {
    return {state:"unread",reason:"Brave 的原网页语言列表无法按原样保存"};
  }
  if(machine!==null)return {state:"conflict",reason:"Brave 网页语言由计算机策略管理"};
  const desired=tag(target);
  if(!desired || !new Intl.Locale(desired).region)return {state:"unavailable"};
  if(lastApplied && fingerprint(user)!==fingerprint(lastApplied.written)) {
    return {state:"restore_pending",reason:"Brave 网页语言在写入后已经改变"};
  }
  const selected=user===null ? [] : languages(user);
  if (selected.length && tag(selected[0])===desired) return {state:"unchanged"};
  const revision=fingerprint(user);
  if(user!==null && !lastApplied && approvedRevision!==revision) {
    return {state:"conflict",reason:"已有 Brave 网页语言策略",replaceRevision:revision};
  }
  // Retargeting preserves the original pinned list. An earlier EnvAlign target
  // does not accumulate in the list when nodes are changed repeatedly.
  const original=lastApplied ? lastApplied.original : user;
  const existing=original===null ? [] : languages(original);
  const next=[desired,...existing.filter(value=>tag(value)!==desired)];
  if(next.length>64)return {state:"unavailable",reason:"网页语言列表过长，未改动"};
  return {state:"ready",slot,backup:{original,written:chosenList(next)}};
}

export function sameBraveLanguageList(current, expected) {
  return validateBraveLanguageList(current) && validateBraveLanguageList(expected) &&
    fingerprint(current)===fingerprint(expected);
}

export function planBraveLanguageListRestore(current, backup) {
  if(!backup) return {state:"nothing_to_restore"};
  if(!validateBraveLanguageList(current)) return {state:"unread"};
  if(fingerprint(current)===fingerprint(backup.original)) return {state:"restored"};
  if(fingerprint(current)!==fingerprint(backup.written)) return {state:"kept"};
  return {state:"ready",slot,value:backup.original};
}

// Every operation leaves a contiguous list. The saved before/after pair can
// identify these intermediate snapshots if the process exits between values.
export function braveLanguageListSteps(before, after) {
  if (!validateBraveLanguageList(before) || !validateBraveLanguageList(after)) {
    throw new Error("无法按原样保存 Brave 网页语言列表");
  }
  const operations=[];
  if (sameBraveLanguageList(before,after)) return operations;
  let current=before;
  const step=(op,next,details={})=>{
    operations.push({op,expected:current,next,...details});
    current=next;
  };
  if (current===null) step("create_key",chosenList([]));
  const nextRows=after?.values ?? [];
  for(let i=0;i<nextRows.length;i++){
    const row=nextRows[i];
    if(current.values[i]?.value===row.value)continue;
    const values=[...current.values];
    values[i]=row;
    step("set_value",{hasSubkeys:false,values},{row});
  }
  while(current.values.length>nextRows.length){
    const row=current.values.at(-1);
    step("delete_value",{hasSubkeys:false,values:current.values.slice(0,-1)},{row});
  }
  if(after===null)step("delete_key",null);
  return operations;
}

export function matchesBraveListProgress(current, from, to) {
  if(!validateBraveLanguageList(current))return false;
  return sameBraveLanguageList(current,from) ||
    braveLanguageListSteps(from,to).some(step=>sameBraveLanguageList(current,step.next));
}
