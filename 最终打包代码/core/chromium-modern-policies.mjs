import path from "node:path";
import { defaultPersistRoot, getTargetRegion } from "./chunk-FWUSOEWI.js";
import { createChromiumLanguageListRegistry, createChromiumTextRegistry } from "./brave-registry.mjs";
import { openBravePolicyTransaction } from "./brave-transaction.mjs";

function chromiumRegistries(browser) {
  const edge = browser === "edge";
  return {
    web:edge ? createChromiumTextRegistry(browser,"DefinePreferredLanguages") : createChromiumLanguageListRegistry(browser),
    rtc:createChromiumTextRegistry(browser,edge?"WebRtcLocalhostIpHandling":"WebRtcIPHandling"),
  };
}

export async function readModernChromiumPolicies(browser) {
  const registries = chromiumRegistries(browser);
  const cells = await Promise.all(Object.values(registries).map(registry=>
    registry.read().then(({machine,user})=>machine ?? user,()=>null)));
  const [web,rtc] = cells;
  return { web:web?.values ? web.values.map(row=>row.value).join(",") : web?.value, rtc:rtc?.value };
}

export async function installedChromiumIds() {
  if (process.platform !== "win32") return [];
  const {findPreviewBrowsers} = await import("./chunk-ZQINTBLD.js");
  return (await findPreviewBrowsers()).map(name=>name.toLowerCase()).filter(id=>["chrome","edge"].includes(id));
}

export async function changeChromiumPolicies(ids, method, target) {
  const groups = await Promise.all(ids.map(async id=>{
    const services = createChromiumModernPolicies(id);
    const changes = [];
    for (const item of ["web","webrtc"]) {
      try {
        const result = await services[item][method](target);
        if (result.state!=="nothing_to_restore") changes.push({id,item,...result});
      } catch (error) {
        changes.push({id,item,state:"failed_unsure",reason:String(error.message ?? error)});
      }
    }
    return changes;
  }));
  return groups.flat();
}

export async function hasChromiumPolicyBackup() {
  if (process.platform !== "win32") return false;
  for (const id of ["chrome","edge"]) {
    const services = createChromiumModernPolicies(id);
    if (await services.web.hasRestore() || await services.webrtc.hasRestore()) return true;
  }
  return false;
}

export function createChromiumModernPolicies(browser,{
  root = path.join(defaultPersistRoot(),"browser-policies",browser), webRegistry, rtcRegistry
} = {}) {
  if (!["chrome","edge"].includes(browser)) throw new Error("不支持的 Chromium 浏览器");
  const edge = browser==="edge";
  const defaults = chromiumRegistries(browser);
  const web = openBravePolicyTransaction({
    root,policy:edge?"edge_languages":"forced_languages",
    registry:webRegistry ?? defaults.web,
  });
  const rtc = openBravePolicyTransaction({
    root,policy:"webrtc",
    registry:rtcRegistry ?? defaults.rtc,
  });
  const wrap = service => ({
    snapshot:service.snapshot,hasRestore:service.hasRestore,
    restore:service.restore,
    apply:async target=>{
      const result=await service.apply(getTargetRegion(target.region).lang);
      return result.reason ? {...result,reason:result.reason.replaceAll("Brave",edge?"Edge":"Chrome")} : result;
    },
  });
  return {web:wrap(web),webrtc:wrap(rtc)};
}
