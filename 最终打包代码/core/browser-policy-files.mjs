import fs from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
export async function readText(file) {
  try {
    return await fs.readFile(file, "utf8");
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw error;
  }
}

export function parsePolicy(text) {
  return text === null ? {} : JSON.parse(text.replace(/^\uFEFF/, ""));
}

export async function replaceFile(file, text) {
  const temp = path.join(path.dirname(file), "." + path.basename(file) + "." + randomUUID() + ".tmp");
  try {
    const stream = await fs.open(temp, "wx");
    try {
      await stream.writeFile(text, "utf8");
      await stream.sync();
    } finally {
      await stream.close();
    }
    await fs.rename(temp, file);
  } finally {
    await fs.unlink(temp).catch(error => {
      if (error.code !== "ENOENT") throw error;
    });
  }
}



