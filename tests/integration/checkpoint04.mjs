import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

const fixture = JSON.parse(readFileSync(process.argv[2] ?? ".env.cp04-fixture.json", "utf8"));
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
assert.ok(url && key?.startsWith("sb_publishable_"), "Use a test project and a publishable key.");
assert.match(fixture.run, /^[a-f0-9]{12}$/);

function client() {
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
function ok({ data, error }) {
  if (error) throw new Error(`${error.code}: ${error.message}`);
  return data;
}
function reject({ error }, code) {
  assert.equal(error?.code, code);
}
async function login(account) {
  const supabase = client();
  const auth = ok(await supabase.auth.signInWithPassword({ email: account.email, password: account.password }));
  assert.equal(auth.user.id, account.id);
  return supabase;
}

const [owner, member, outsider] = await Promise.all([fixture.owner, fixture.member, fixture.outsider].map(login));
const group = ok(await owner.rpc("create_group", { p_name: `CP04 API ${fixture.run}` }));
const code = ok(await owner.rpc("create_invite", { p_group_id: group }));
ok(await member.rpc("join_group", { p_code: code }));
const args = { p_group_id: group, p_month: "2026-12-01", p_limit_minor: 10_000 };
const read = async (viewer) => ok(await viewer.from("budgets").select("month, limit_minor").eq("group_id", group).order("month"));

assert.deepEqual(await read(owner), []);
assert.equal(ok(await owner.rpc("set_budget", args)), 10_000);
assert.equal(ok(await owner.rpc("set_budget", { ...args, p_limit_minor: 20_001 })), 20_001);
assert.equal(ok(await owner.rpc("set_budget", { ...args, p_month: "2026-11-01" })), 10_000);
const expected = [{ month: "2026-11-01", limit_minor: 10_000 }, { month: "2026-12-01", limit_minor: 20_001 }];
assert.deepEqual(await read(owner), expected);
assert.deepEqual(await read(member), expected);
assert.deepEqual(await read(outsider), []);
console.log("PASS budget create/update, previous period and RLS reads");

for (const viewer of [member, outsider]) reject(await viewer.rpc("set_budget", args), "42501");
for (const viewer of [owner, member, outsider]) {
  reject(await viewer.from("budgets").update({ limit_minor: 42 }).eq("group_id", group), "42501");
}
const anonymous = client();
assert.ok((await anonymous.rpc("set_budget", args)).error);
assert.ok((await anonymous.from("budgets").select("limit_minor").eq("group_id", group)).error);
console.log("PASS member, outsider and anonymous write denied; direct owner write denied");

for (const invalid of [0, -1, 0.1, Number.MAX_SAFE_INTEGER + 1]) {
  reject(await owner.rpc("set_budget", { ...args, p_limit_minor: invalid }), "22023");
}
reject(await owner.rpc("set_budget", { ...args, p_month: "2026-12-15" }), "22023");
assert.deepEqual(await read(owner), expected);
console.log("PASS canonical month and integer kopeck constraints, unchanged budgets after rejection");
