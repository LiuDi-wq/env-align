import fs from "node:fs/promises";
import path from "node:path";
import { defaultPersistRoot, getTargetRegion } from "./chunk-FWUSOEWI.js";
import { createBraveRegistry, createBraveLanguageRegistry } from "./brave-registry.mjs";
import { openBravePolicyTransaction } from "./brave-transaction.mjs";

export function createInstalledBraveAdapter({
  roots = [process.env.ProgramFiles,process.env["ProgramFiles(x86)"],process.env.LOCALAPPDATA],
  stateRoot = path.join(defaultPersistRoot(),"brave"),
  registry = createBraveRegistry(),
  webRegistry = createBraveLanguageRegistry(),
  rtcRegistry = createBraveRegistry("WebRtcIPHandling"),
} = {}) {
  const tx = openBravePolicyTransaction({root:stateRoot,registry});
  const webpage = webRegistry && openBravePolicyTransaction({
    root:stateRoot,registry:webRegistry,policy:"forced_languages"
  });
  const rtc = rtcRegistry && openBravePolicyTransaction({root:stateRoot,registry:rtcRegistry,policy:"webrtc"});
  async function available() {
    const files=await Promise.all(roots.filter(root=>root && path.isAbsolute(root)).map(async root=>{
      const file=path.join(root,"BraveSoftware","Brave-Browser","Application","brave.exe");
      try { return (await fs.stat(file)).isFile(); }
      catch(error) { if(error.code==="ENOENT")return false; throw error; }
    }));
    return files.some(Boolean);
  }
  return {
    available,
    snapshot:tx.snapshot,hasRestore:tx.hasRestore,
    webrtc:rtc ? {
      snapshot:rtc.snapshot,hasRestore:rtc.hasRestore,
      async apply() {
        if(!await available())return {state:"unavailable",reason:"没找到 Brave 安装"};
        return rtc.apply();
      },
      restore:rtc.restore,
    } : null,
    web:webpage ? {
      snapshot:webpage.snapshot,hasRestore:webpage.hasRestore,
      async apply(target,revision) {
        if(!await available())return {state:"unavailable",reason:"没找到 Brave 安装"};
        const result=await webpage.apply(getTargetRegion(target.region).lang,revision);
        if(result.state==="conflict") {
          return {...result,owner:result.replaceRevision ? "unknown" : "managed"};
        }
        return result;
      },
      restore:webpage.restore
    } : null,
    async apply(target,revision) {
      if(!await available())return {state:"unavailable",reason:"没有找到 Brave 安装"};
      return tx.apply(getTargetRegion(target.region).lang,revision);
    },
    restore:tx.restore
  };
}
