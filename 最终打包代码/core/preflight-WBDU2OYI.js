#!/usr/bin/env node
import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);
import "./chunk-ZDIEGRZC.js";

// src/persist/preflight.ts
var INSTALLER_PREFLIGHT_BLOCKED_EXIT = 43;
function installerPreflightExitCode(status) {
  return status.health !== "recovery_required" && status.transaction.kind === "none" ? 0 : INSTALLER_PREFLIGHT_BLOCKED_EXIT;
}
export {
  INSTALLER_PREFLIGHT_BLOCKED_EXIT,
  installerPreflightExitCode
};
//# sourceMappingURL=preflight-WBDU2OYI.js.map