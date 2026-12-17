import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

const fixturePath = process.argv[2] ?? ".env.cp05-fixture.json";
const fixture = JSON.parse(readFileSync(fixturePath, "utf8"));
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const runtimeKey = process.env.AI_RUNTIME_KEY;
assert.ok(url && key?.startsWith("sb_publishable_") && /^[0-9a-f]{64}$/.test(runtimeKey ?? ""), "Use test credentials and a provisioned AI runtime.");
assert.match(fixture.run, /^[a-f0-9]{12}$/);

function client(options = {}) {
  const { global, ...clientOptions } = options;
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false }, ...clientOptions,
    global: {
      ...global,
      fetch: (input, init) => {
        const timeout = AbortSignal.timeout(25_000);
        const signal = init?.signal ? AbortSignal.any([init.signal, timeout]) : timeout;
        const headers = new Headers(init?.headers);
        headers.set("Connection", "close");
        return fetch(input, { ...init, signal, headers });
      },
    },
  });
}
function ok({ data, error }) {
  if (error) throw new Error(`${error.code}: ${error.message}`);
  return data;
}
function deny({ error }, code = "42501") {
  assert.equal(error?.code, code);
}
async function login(account) {
  const normal = client();
  const auth = ok(await normal.auth.signInWithPassword({ email: account.email, password: account.password }));
  assert.equal(auth.user.id, account.id);
  const worker = client({
    accessToken: async () => auth.session.access_token,
    global: { headers: { "x-splitflow-ai-key": runtimeKey } },
  });
  return { normal, worker };
}
const [owner, member, outsider] = await Promise.all([fixture.owner, fixture.member, fixture.outsider].map(login));
async function groupFor(actor, name) {
  const found = ok(await actor.normal.from("groups").select("id").eq("name", name).maybeSingle());
  return found?.id ?? ok(await actor.normal.rpc("create_group", { p_name: name }));
}
const groupA = await groupFor(owner, `CP05 Assistant ${fixture.run}`);
const groupB = await groupFor(member, `CP05 Queue ${fixture.run}`);
const groupC = await groupFor(outsider, `CP05 Private ${fixture.run}`);
const joined = ok(await member.normal.from("group_members").select("group_id").eq("group_id", groupA).eq("user_id", fixture.member.id).maybeSingle());
if (!joined) {
  const code = ok(await owner.normal.rpc("create_invite", { p_group_id: groupA }));
  ok(await member.normal.rpc("join_group", { p_code: code }));
}

const digest = createHash("sha256").update(fixture.run).digest("hex");
const args = (groupId, appLimit, userLimit, parallel) => ({
  p_group_id: groupId, p_fingerprint: digest, p_app_limit: appLimit, p_user_limit: userLimit, p_parallel: parallel,
});
const lookup = (groupId, fingerprint = digest) => ({ p_group_id: groupId, p_fingerprint: fingerprint });
const fake = { plan: { focus: "structure", recommendations: ["track_more"] } };

assert.ok((await client().rpc("ai_reserve", args(groupA, 40, 5, 1))).error);
deny(await owner.normal.rpc("ai_reserve", args(groupA, 40, 5, 1)));
deny(await owner.normal.rpc("ai_read", lookup(groupA)));
deny(await outsider.worker.rpc("ai_read", lookup(groupA)));
deny(await outsider.worker.rpc("ai_reserve", args(groupA, 40, 5, 1)));
console.log("PASS anonymous, missing server key and outsider denied");

const [a, b] = await Promise.all([
  owner.worker.rpc("ai_reserve", args(groupA, 40, 5, 1)).then(ok),
  member.worker.rpc("ai_reserve", args(groupB, 40, 5, 1)).then(ok),
]);
assert.deepEqual([a.status, b.status].sort(), ["busy", "reserved"]);
const first = a.status === "reserved" ? { actor: owner, group: groupA, response: a } : { actor: member, group: groupB, response: b };
const wrongMember = first.group === groupA ? member : outsider;
const finish = { p_group_id: first.group, p_lease_id: first.response.leaseId, p_result: fake };
const invalidFinish = await wrongMember.worker.rpc("ai_finish", finish);
assert.ok(invalidFinish.error?.code === "42501" || invalidFinish.data === false);
assert.equal(ok(await first.actor.worker.rpc("ai_finish", finish)), true);
assert.equal(ok(await first.actor.worker.rpc("ai_finish", finish)), false);
assert.deepEqual(ok(await first.actor.worker.rpc("ai_read", lookup(first.group))).result, fake);
assert.equal(ok(await first.actor.worker.rpc("ai_read", lookup(first.group, "2".repeat(64)))), null);
assert.equal(ok(await outsider.worker.rpc("ai_read", lookup(groupC))), null);
assert.equal(ok(await first.actor.worker.rpc("ai_reserve", args(first.group, 1, 1, 1))).status, "cached");
const newKey = { ...args(first.group, 40, 1, 1), p_fingerprint: "3".repeat(64) };
assert.equal(ok(await first.actor.worker.rpc("ai_reserve", newKey)).status, "quota");
assert.equal(ok(await outsider.worker.rpc("ai_reserve", args(groupC, 1, 5, 1))).status, "quota");
console.log("PASS cache scoped by group/fingerprint, atomic cross-group parallel and shared/per-user quotas");

const q = await Promise.all([
  outsider.worker.rpc("ai_reserve", args(groupC, 2, 5, 8)).then(ok),
  member.worker.rpc("ai_reserve", { ...args(groupB, 2, 5, 8), p_fingerprint: "4".repeat(64) }).then(ok),
]);
assert.deepEqual(q.map(({ status }) => status).sort(), ["quota", "reserved"]);
const next = q[0].status === "reserved" ? { actor: outsider, group: groupC, response: q[0] } : { actor: member, group: groupB, response: q[1] };
assert.equal(ok(await next.actor.worker.rpc("ai_finish", {
  p_group_id: next.group, p_lease_id: next.response.leaseId, p_result: null,
})), true);
console.log("PASS concurrent final daily slot reserved only once");

// Supply a completely synthetic group for the browser checks. These are ordinary user RPCs.
const current = new Date();
const month = current.toISOString().slice(0, 7);
const prev = new Date(Date.UTC(current.getUTCFullYear(), current.getUTCMonth() - 1, 1)).toISOString().slice(0, 7);
for (const [period, day, category, minor, payer] of [
  [month, "01", "Продукты", 214_000, fixture.owner.id],
  [month, "03", "Кафе", 316_000, fixture.owner.id],
  [month, "07", "Транспорт", 190_000, fixture.owner.id],
  [prev, "01", "Продукты", 150_000, fixture.owner.id],
  [prev, "03", "Кафе", 210_000, fixture.owner.id],
]) {
  ok(await owner.normal.rpc("create_expense", {
    p_group_id: groupA, p_payer_id: payer, p_amount_minor: minor, p_category: category,
    p_spent_on: period + "-" + day, p_member_ids: [fixture.owner.id, fixture.member.id],
  }));
}
ok(await owner.normal.rpc("set_budget", { p_group_id: groupA, p_month: month + "-01", p_limit_minor: 900_000 }));
writeFileSync(fixturePath, JSON.stringify({ ...fixture, groupId: groupA, outsiderGroupId: groupC, month }));
console.log("PASS browser fixtures prepared with normal authenticated RPCs");
