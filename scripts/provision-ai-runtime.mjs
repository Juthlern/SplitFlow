import { createHash, randomBytes } from "node:crypto";
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";

const file = ".env.local";
const env = existsSync(file) ? parseEnv(readFileSync(file, "utf8")) : {};
const existing = env.AI_RUNTIME_KEY;
if (existing !== undefined && !/^[0-9a-f]{64}$/.test(existing)) {
  throw new Error("AI_RUNTIME_KEY exists but is invalid. Check the local configuration.");
}
const key = existing ?? randomBytes(32).toString("hex");
if (!existing) appendFileSync(file, `\nAI_RUNTIME_KEY=${key}\n`, { mode: 0o600 });
console.log(createHash("sha256").update(key).digest("hex"));
