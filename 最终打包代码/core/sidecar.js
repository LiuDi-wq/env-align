#!/usr/bin/env node
import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);
import {
  GuiSession,
  startGuiServer
} from "./chunk-KWRE6FSB.js";
import { logOperation } from "./diagnostics.js";
import "./chunk-ZQINTBLD.js";
import "./chunk-FWUSOEWI.js";
import "./chunk-ZDIEGRZC.js";

// src/gui/sidecar.ts
var sessionToken = process.env.CC_FIX_GUI_TOKEN;
var sessionId = process.env.CC_FIX_GUI_SESSION_ID;
if (sessionToken === void 0 || sessionId === void 0) {
  process.stderr.write("Desktop GUI sidecar requires an authenticated session\n");
  process.exit(2);
}
// 只记下来，不改变原来出错后的行为
process.on("uncaughtExceptionMonitor", (error) => { void logOperation("ERROR", `后台意外出错：${error?.stack ?? error}`); });
var session = new GuiSession(sessionToken, sessionId);
var server = await startGuiServer(0, { session });
process.stdout.write(`${JSON.stringify({ type: "ready", sessionId, url: server.bootstrapUrl() })}
`);
var stopping = false;
var stop = () => {
  if (stopping) return;
  stopping = true;
  server.close((error) => process.exit(error === void 0 ? 0 : 1));
  setTimeout(() => process.exit(1), 5e3).unref();
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
//# sourceMappingURL=sidecar.js.map