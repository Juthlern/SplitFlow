import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

const fixture = JSON.parse(readFileSync(process.argv[2] ?? ".env.sf03-fixture.json", "utf8"));
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
assert.ok(url && key?.startsWith("sb_publishable_"), "Use a Supabase URL and publishable key.");

function client() {
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

function result(response, operation) {
  assert.ifError(response.error && new Error(`${operation}: ${response.error.code} ${response.error.message}`));
  return response.data;
}

function rejected(response, code) {
  assert.equal(response.error?.code, code);
}

async function rest(path, token, options = {}) {
  const headers = { apikey: key, ...options.headers };
  if (token) headers.Authorization = `Bearer ${token}`;
  return fetch(new URL(`/rest/v1/${path}`, url), { ...options, headers });
}

const owner = client();
const member = client();
const wrongLogin = await owner.auth.signInWithPassword({ email: fixture.owner.email, password: `${fixture.owner.password}!` });
rejected(wrongLogin, "invalid_credentials");
const ownerLogin = result(await owner.auth.signInWithPassword(fixture.owner), "Owner sign-in");
const memberLogin = result(await member.auth.signInWithPassword(fixture.member), "Member sign-in");
assert.notEqual(ownerLogin.user.id, memberLogin.user.id);
assert.equal(ownerLogin.user.id, fixture.owner.id);
assert.equal(memberLogin.user.id, fixture.member.id);
const ownerToken = ownerLogin.session.access_token;
const memberToken = memberLogin.session.access_token;
const profile = result(await owner.from("profiles").select("display_name").eq("id", fixture.owner.id).single(), "Profile");
assert.equal(profile.display_name, fixture.owner.displayName);
console.log("PASS independent password sessions, invalid password and signup profile trigger");

const groupA = result(await owner.rpc("create_group", { p_name: `SF03 A ${fixture.run}` }), "Create group A");
const groupB = result(await member.rpc("create_group", { p_name: `SF03 B ${fixture.run}` }), "Create group B");
const initialMembers = result(await owner.from("group_members").select("user_id").eq("group_id", groupA), "Owner membership");
assert.deepEqual(initialMembers, [{ user_id: fixture.owner.id }]);
assert.deepEqual(result(await owner.from("profiles").select("id").eq("id", fixture.member.id), "Unrelated profile"), []);

for (const [group, token] of [[groupA, memberToken], [groupB, ownerToken]]) {
  const read = await rest(`groups?id=eq.${group}&select=id,name`, token);
  assert.equal(read.status, 200);
  assert.deepEqual(await read.json(), []);
  const roster = await rest(`group_members?group_id=eq.${group}&select=user_id`, token);
  assert.equal(roster.status, 200);
  assert.deepEqual(await roster.json(), []);
  const update = await rest(`groups?id=eq.${group}`, token, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: "SF03 rejected update" }),
  });
  assert.equal(update.status, 403);
}
const guest = await rest("groups?select=id");
assert.ok([401, 403].includes(guest.status));
rejected(await member.from("group_members").insert({ group_id: groupA, user_id: fixture.member.id }), "42501");
rejected(await member.rpc("create_invite", { p_group_id: groupA }), "42501");
console.log("PASS atomic owner membership, anonymous denial and cross-group direct REST reads/writes");

rejected(await member.rpc("join_group", { p_code: fixture.expiredCode }), "22023");
assert.deepEqual(result(await member.from("groups").select("id").eq("id", fixture.expiredGroupId), "Expired group's visibility"), []);
const revokedCode = result(await owner.rpc("create_invite", { p_group_id: groupA }), "Create revocable invite");
const [revokedInvite] = result(
  await owner.from("invites").select("id").eq("group_id", groupA).order("created_at", { ascending: false }).limit(1),
  "Owner invite list",
);
rejected(await member.rpc("revoke_invite", { p_group_id: groupA, p_invite_id: revokedInvite.id }), "42501");
result(await owner.rpc("revoke_invite", { p_group_id: groupA, p_invite_id: revokedInvite.id }), "Revoke invite");
rejected(await member.rpc("join_group", { p_code: revokedCode }), "22023");
assert.deepEqual(result(await member.from("groups").select("id").eq("id", groupA), "Revoked group's visibility"), []);

const activeCode = result(await owner.rpc("create_invite", { p_group_id: groupA }), "Create active invite");
assert.match(activeCode, /^[0-9a-f]{64}$/);
assert.equal(result(await member.rpc("join_group", { p_code: activeCode }), "Join group"), groupA);
assert.equal(result(await member.rpc("join_group", { p_code: activeCode }), "Join again"), groupA);
const roster = result(
  await member.from("group_members").select("user_id, profiles(display_name)").eq("group_id", groupA),
  "Joined group's members",
);
assert.equal(roster.length, 2);
assert.ok(roster.some((row) => row.profiles.display_name === fixture.owner.displayName));
assert.deepEqual(result(await member.from("invites").select("id").eq("group_id", groupA), "Member invite visibility"), []);
rejected(await owner.from("invites").select("token_hash").eq("group_id", groupA), "42501");
console.log("PASS valid join, idempotency, expired/revoked codes, owner-only metadata and hidden hashes");

const expenseInput = {
  p_group_id: groupA,
  p_payer_id: fixture.owner.id,
  p_amount_minor: 101,
  p_category: "SF03",
  p_spent_on: "2026-12-17",
  p_member_ids: [fixture.member.id, fixture.owner.id],
};
rejected(await owner.rpc("create_expense", { ...expenseInput, p_group_id: groupB }), "42501");
for (const amount of [0, -1, 0.1, Number.MAX_SAFE_INTEGER + 1]) {
  rejected(await owner.rpc("create_expense", { ...expenseInput, p_amount_minor: amount }), "22023");
}
rejected(await owner.rpc("create_expense", { ...expenseInput, p_member_ids: [fixture.owner.id, fixture.owner.id] }), "22023");
rejected(await owner.rpc("create_expense", { ...expenseInput, p_member_ids: [] }), "22023");
rejected(await owner.rpc("create_expense", { ...expenseInput, p_payer_id: groupA }), "23503");
rejected(await owner.from("expense_splits").insert({
  group_id: groupA, expense_id: groupA, user_id: fixture.owner.id, amount_minor: 1,
}), "42501");
assert.deepEqual(result(await owner.from("expenses").select("id").eq("group_id", groupA), "Failed expense atomicity"), []);
const expenseId = result(await owner.rpc("create_expense", expenseInput), "Atomic expense");
const splits = result(await member.from("expense_splits").select("user_id, amount_minor").eq("expense_id", expenseId).order("user_id"), "Exact expense splits");
assert.deepEqual(splits, [fixture.owner.id, fixture.member.id].sort().map((user_id, index) => ({ user_id, amount_minor: 51 - index })));
console.log("PASS monetary limits, foreign keys, blocked direct split writes, rollback and 51/50 rounding");

result(await owner.auth.signOut({ scope: "local" }), "Owner sign-out");
assert.equal(result(await owner.auth.getSession(), "Owner's local session").session, null);
assert.equal(result(await member.auth.getUser(), "Independent session still valid").user.id, fixture.member.id);
console.log("PASS sign-out leaves the other session active");
