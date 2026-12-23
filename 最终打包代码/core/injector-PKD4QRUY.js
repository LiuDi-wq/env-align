#!/usr/bin/env node
import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);
import "./chunk-ZDIEGRZC.js";

// src/run/injector.ts
import { spawn } from "child_process";
import { access } from "fs/promises";
function buildEnvVars(target) {
  return {
    TZ: target.timezone,
    LANG: target.lang,
    LC_ALL: target.lcAll
  };
}
var SIGNAL_NUMBERS = {
  SIGHUP: 1,
  SIGINT: 2,
  SIGQUIT: 3,
  SIGABRT: 6,
  SIGKILL: 9,
  SIGTERM: 15
};
function runWithInjectedEnv(command, args, target) {
  const envVars = buildEnvVars(target);
  const child = spawn(command, args, {
    env: { ...process.env, ...envVars },
    stdio: "inherit"
  });
  return new Promise((resolve, reject) => {
    child.on("error", (error) => {
      reject(error);
    });
    child.on("close", (code, signal) => {
      if (code !== null) {
        resolve(code);
        return;
      }
      resolve(128 + (SIGNAL_NUMBERS[signal ?? ""] ?? 1));
    });
  });
}
async function runDesktop(target) {
  const desktopPaths = [
    `${process.env.LOCALAPPDATA}\\Programs\\claude-desktop\\Claude.exe`,
    `${process.env.LOCALAPPDATA}\\Programs\\Claude\\Claude.exe`,
    "C:\\Program Files\\Claude\\Claude.exe"
  ];
  for (const desktopPath of desktopPaths) {
    try {
      await access(desktopPath);
      return runWithInjectedEnv(desktopPath, [], target);
    } catch {
    }
  }
  console.error("\u672A\u627E\u5230 Claude Desktop \u5B89\u88C5\u8DEF\u5F84");
  return 1;
}
export {
  buildEnvVars,
  runDesktop,
  runWithInjectedEnv
};
//# sourceMappingURL=injector-PKD4QRUY.js.map