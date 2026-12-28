import fs from "node:fs/promises";
import path from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { parsePolicy, readText, replaceFile } from "./browser-policy-files.mjs";
import { planFirefoxLocalePolicy, restoreFirefoxLocalePolicy, prepareFirefoxForcedRestore } from "./chunk-ZQINTBLD.js";

import {
  createFileMutationCoordinator, MutationBusyError, MutationRecoveryRequiredError, withPersistTransactionLock
} from "./chunk-FWUSOEWI.js";

const coordinator = createFileMutationCoordinator();

export function openFirefoxPolicyTransaction(policyFile, {
  stateRoot, onPrepared, beforeForcedBackup, item = "locale",
  planPolicy = planFirefoxLocalePolicy, restorePolicy = restoreFirefoxLocalePolicy,
} = {}) {
  policyFile = path.resolve(policyFile);
  const root = path.resolve(stateRoot ?? path.join(path.dirname(policyFile), ".envalign-state"));
  const key = process.platform === "win32" ? policyFile.toLowerCase() : policyFile;
  const id = createHash("sha256").update(key).digest("hex");
  const journalFile = path.join(root, "firefox-policy-" + id + (item === "locale" ? "" : "-" + item) + ".json");

  async function withLock(operation, work) {
    try {
      return await withPersistTransactionLock(root, coordinator, operation, work);
    } catch (error) {
      if (error instanceof MutationBusyError) return { state: "busy" };
      if (error instanceof MutationRecoveryRequiredError) return { state: "restore_pending" };
      throw error;
    }
  }

  async function loadJournal() {
    const text = await readText(journalFile);
    if (text === null) return null;
    const journal = JSON.parse(text);
    if (journal.schema !== 1 || ![journal.before, journal.after].every(x => typeof x === "string" || x === null) ||
        typeof journal.after !== "string" || !journal.backup || !journal.backup.expected) {
      throw new Error("Invalid Firefox policy journal");
    }
    return journal;
  }

  async function forceCandidate() {
    const journal = await loadJournal();
    if (!journal) return null;
    const raw=await readText(policyFile);
    const force=prepareFirefoxForcedRestore(parsePolicy(raw),journal.backup);
    if(!force) return null;
    const revision=createHash("sha256").update(JSON.stringify([key,raw,journal.backup])).digest("hex");
    return {raw,force,revision};
  }

  return {
    async hasRestore() { return !!await loadJournal(); },
    forcePreview() {
      return withLock("persist.recover",async()=>{
        const candidate=await forceCandidate();
        return candidate ? {
          browserName:"Firefox",itemLabel:"界面语言",revision:candidate.revision,
          currentValue:candidate.force.currentValue,originalValue:candidate.force.originalValue
        } : null;
      });
    },
    forceRestore(revision) {
      return withLock("persist.recover",async()=>{
        const candidate=await forceCandidate();
        if(!candidate || candidate.revision!==revision)return {state:"changed"};
        const recoveryFile=path.join(root,"firefox-before-manual-restore-"+randomUUID()+".json");
        try {
          await beforeForcedBackup?.();
          await replaceFile(recoveryFile,JSON.stringify({
            schema:1, browser:"firefox",item:"intl.locale.requested",
            capturedAt:new Date().toISOString(), previous:candidate.force.current
          }));
        } catch {
          return {state:"backup_failed"};
        }
        if(await readText(policyFile)!==candidate.raw)return {state:"changed"};
        const next=JSON.stringify(candidate.force.document,null,2)+"\n";
        await replaceFile(policyFile,next);
        if(await readText(policyFile)!==next)return {state:"restore_pending"};
        await fs.unlink(journalFile);
        return {state:"restored",reason:"已先备份你刚才改过的语言设置"};
      });
    },

    apply(targetLang, replaceRevision = null) {
      return withLock("persist.browser-policy", async () => {
        const prior = await loadJournal();
        const current = await readText(policyFile);
        const document = parsePolicy(current);
        const changedOutsideSlot = !!prior && current !== prior.after;
        if (changedOutsideSlot && restorePolicy(document,prior.backup).state !== "restored") {
          return { state: "restore_pending" };
        }
        const revision = createHash("sha256").update(key).update("\0").update(current ?? "").digest("hex");
        const plan = planPolicy(document, targetLang, !!prior || replaceRevision === revision);
        if (plan.state !== "ready") {
          return { state: plan.state, reason: plan.reason, ...(plan.canReplace ? { replaceRevision: revision } : {}) };
        }
        const after = JSON.stringify(plan.document, null, 2) + "\n";
        const next = {
          schema: 1,
          before: prior ? prior.before : current,
          after,
          backup: prior ? { ...prior.backup, expected: plan.backup.expected } : plan.backup,
          mergeOnRestore: changedOutsideSlot || prior?.mergeOnRestore === true,
          priorAfter: prior?.after,
          priorBackup: prior?.backup,
        };
        await replaceFile(journalFile, JSON.stringify(next));
        await onPrepared?.();
        if (await readText(policyFile) !== current) {
          if (prior) await replaceFile(journalFile, JSON.stringify(prior));
          else await fs.unlink(journalFile);
          return { state: "changed_before_apply" };
        }
        await replaceFile(policyFile, after);
        if (prior) {
          // Once the new target is committed, the intermediate region is no longer ours.
          await replaceFile(journalFile, JSON.stringify({
            schema: next.schema, before: next.before, after: next.after, backup: next.backup,
            mergeOnRestore: next.mergeOnRestore
          }));
        }
        return { state: "written" };
      });
    },

    restore(choice) {
      return withLock("persist.recover", async () => {
        const journal = await loadJournal();
        if (!journal) return { state: "nothing_to_restore" };
        const current = await readText(policyFile);
        if (current === journal.before) {
          await fs.unlink(journalFile);
          return { state: "restored" };
        }
        let next;
        if (!journal.mergeOnRestore && (current === journal.after || current === journal.priorAfter)) {
          next = journal.before;
        } else if (current !== null) {
          const document = parsePolicy(current);
          let result = restorePolicy(document, journal.backup);
          if (result.state === "kept" && journal.priorBackup) {
            result = restorePolicy(document, journal.priorBackup);
          }
          if (result.state === "kept") return result;
          next = journal.before === null && Object.keys(result.document).length === 0
            ? null : JSON.stringify(result.document, null, 2) + "\n";
        } else {
          return { state: "kept" };
        }
        if(choice){
          if(choice.mode==="current")next=current;
          else {
            const document=parsePolicy(current);
            const clearing=choice.mode==="unset" || choice.source===null;
            const backup={...journal.backup};
            if(item==="locale" && Object.hasOwn(document.policies??{},"RequestedLocales"))return {state:"kept"};
            if(clearing){
              backup.present=false;
              backup.original={};
            }else{
              const plan=planPolicy({},choice.language??choice.source,true);
              if(plan.state!=="ready")return {state:"restore_pending",reason:"模板中的语言无效"};
              backup.present=true;
              backup.original=plan.backup.expected;
              if(typeof choice.source==="string" && item==="web")
                backup.original["intl.accept_languages"].Value=choice.source;
            }
            let result=restorePolicy(document,backup);
            if(result.state==="kept" && journal.priorBackup)
              result=restorePolicy(document,{...backup,expected:journal.priorBackup.expected});
            if(result.state!=="restored")return result;
            next=journal.before===null && !Object.keys(result.document).length?null:JSON.stringify(result.document,null,2)+"\n";
          }
        }
        if (await readText(policyFile) !== current) return { state: "kept" };
        if(next!==current){
          if (next === null) await fs.unlink(policyFile);
          else await replaceFile(policyFile, next);
          if(await readText(policyFile)!==next)return {state:"restore_pending"};
        }
        await fs.unlink(journalFile);
        return { state: "restored" };
      });
    }
  };
}








