import { createHash, randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { parseEnv } from "node:util";

const keyFile = ".env.production.runtime-key";
const sqlFile = ".env.production.runtime-key.sql";
const localEnv = existsSync(".env.local") ? parseEnv(readFileSync(".env.local", "utf8")) : {};
const existing = existsSync(keyFile);
const key = existing
  ? parseEnv(readFileSync(keyFile, "utf8")).AI_RUNTIME_KEY
  : randomBytes(32).toString("hex");
if (!/^[0-9a-f]{64}$/.test(key ?? "") || key === localEnv.AI_RUNTIME_KEY || key === process.env.AI_RUNTIME_KEY) {
  throw new Error("Invalid or reused Production runtime key.");
}
const hash = createHash("sha256").update(key).digest("hex");
const sql = `-- Apply only after explicit approval and with Production AI in mock mode.
begin;
insert into splitflow_private.ai_runtime_key (slot, key_hash)
values (true, decode('${hash}', 'hex'))
on conflict (slot) do update set key_hash = excluded.key_hash;
commit;
-- Verify only a boolean; never return the stored hash.
select exists (
  select 1 from splitflow_private.ai_runtime_key
  where slot and key_hash = decode('${hash}', 'hex')
) as key_matches;
`;
if (!existing) writeFileSync(keyFile, `AI_RUNTIME_KEY=${key}\n`, { flag: "wx", mode: 0o600 });
if (existsSync(sqlFile)) {
  if (readFileSync(sqlFile, "utf8") !== sql) throw new Error("Existing SQL does not match the Production runtime key.");
} else {
  writeFileSync(sqlFile, sql, { flag: "wx", mode: 0o600 });
}
console.log("Production key and matching SQL prepared in two ignored local files.");
