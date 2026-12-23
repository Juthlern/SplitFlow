import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { calculateBalances } from "../../lib/domain/finance.ts";
import { analyzeMonth } from "../../lib/domain/analytics.ts";

const fixture = JSON.parse(readFileSync(process.argv[2] ?? ".env.cp03-fixture.json", "utf8"));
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

const [a, b, c] = await Promise.all([fixture.owner, fixture.member, fixture.late].map(login));
const A = fixture.owner.id;
const B = fixture.member.id;
const C = fixture.late.id;
const group = ok(await a.rpc("create_group", { p_name: `CP03 API ${fixture.run}` }));
const other = ok(await c.rpc("create_group", { p_name: `CP03 Private ${fixture.run}` }));
const code = ok(await a.rpc("create_invite", { p_group_id: group }));
ok(await b.rpc("join_group", { p_code: code }));
const read = async (viewer = a) => ok(await viewer.rpc("group_ledger", { p_group_id: group }));
const args = {
  p_group_id: group, p_amount_minor: 101, p_payer_id: A, p_member_ids: [B, A],
  p_category: "Synthetic API", p_spent_on: "2026-12-17", p_description: "fixture",
};
const created = ok(await a.rpc("create_expense", args));
const before = await read();
const expectedSplits = [A, B].sort().map((userId, index) => ({ userId, amountMinor: 51 - index }));
assert.deepEqual(before.expenses[0].splits, expectedSplits);
assert.equal(await read(c), null);
assert.deepEqual(ok(await c.from("expenses").select("id").eq("id", created)), []);
const guest = await client().rpc("group_ledger", { p_group_id: group });
assert.ok(guest.error);
reject(await c.rpc("create_expense", args), "42501");
reject(await a.rpc("create_expense", { ...args, p_group_id: other }), "42501");
ok(await c.rpc("join_group", { p_code: code }));
ok(await b.rpc("join_group", { p_code: code })); // Reusing a valid multi-use code is idempotent for a member.
const joined = await read();
assert.equal(joined.members.length, 3);
assert.deepEqual(joined.expenses[0].splits, expectedSplits);
console.log("PASS access isolation, closed anonymous RPC, exact 51/50 split and unchanged history after joining");

const edit = { ...args, p_expense_id: created, p_revision: 1, p_amount_minor: 100, p_member_ids: [B, C] };
reject(await b.rpc("update_expense", edit), "42501");
reject(await c.rpc("delete_expense", { p_group_id: group, p_expense_id: created, p_revision: 1 }), "42501");
reject(await a.rpc("update_expense", { ...edit, p_member_ids: [B, B] }), "22023");
assert.deepEqual((await read()).expenses[0], joined.expenses[0]);
// Competing requests with the same revision: only one authorized write can win.
const [first, second, nonAuthor] = await Promise.all([
  a.rpc("update_expense", edit), a.rpc("update_expense", edit), b.rpc("update_expense", edit),
]);
assert.equal([first, second].filter(({ error }) => !error).length, 1);
assert.equal([first, second].find(({ error }) => error)?.error?.code, "40001");
reject(nonAuthor, "42501");
reject(await a.rpc("update_expense", edit), "40001");
const updated = (await read()).expenses[0];
assert.deepEqual(updated.splits.map((split) => split.userId), [B, C].sort());
assert.deepEqual(updated.splits.map((split) => split.amountMinor), [50, 50]);
assert.equal(updated.payer_id, A);
assert.equal(updated.revision, 2);
const memberExpense = ok(await b.rpc("create_expense", { ...args, p_payer_id: B, p_member_ids: [B], p_amount_minor: 30 }));
reject(await a.rpc("delete_expense", { p_group_id: group, p_expense_id: memberExpense, p_revision: 1 }), "42501");
await b.rpc("delete_expense", { p_group_id: group, p_expense_id: memberExpense, p_revision: 1 }).then(ok);
console.log("PASS creator-only edit/delete, stale version rejection, subset allocation and failed edit rollback");

const settle = {
  p_id: randomUUID(), p_group_id: group, p_from_user_id: B, p_to_user_id: A,
  p_amount_minor: 50, p_settled_on: "2026-12-17",
};
reject(await c.rpc("record_settlement", settle), "42501");
reject(await b.rpc("record_settlement", { ...settle, p_to_user_id: randomUUID() }), "23503");
reject(await b.rpc("record_settlement", { ...settle, p_amount_minor: 1.5 }), "22023");
await Promise.all([b.rpc("record_settlement", settle), b.rpc("record_settlement", settle)]).then((responses) => responses.forEach(ok));
const after = await read();
assert.equal(after.settlements.length, 1);
const balances = calculateBalances(
  after.members.map(({ id }) => id),
  after.expenses.map((expense) => ({ payerId: expense.payer_id, amountMinor: expense.amount_minor, splits: expense.splits })),
  after.settlements.map((entry) => ({ fromUserId: entry.from_user_id, toUserId: entry.to_user_id, amountMinor: entry.amount_minor })),
);
assert.equal(balances.find(({ userId }) => userId === A).netMinor, 50);
assert.equal(balances.find(({ userId }) => userId === B).netMinor, 0);
assert.equal(balances.find(({ userId }) => userId === C).netMinor, -50);
reject(await a.from("expenses").update({ category: "blocked" }).eq("id", created), "42501");
ok(await a.rpc("delete_expense", { p_group_id: group, p_expense_id: created, p_revision: 2 }));
assert.equal((await read()).expenses.length, 0);
assert.deepEqual(ok(await a.from("expense_splits").select("expense_id").eq("expense_id", created)), []);
console.log("PASS settlement authorization, idempotency, recalculated balances and cascading split deletion");

const futureDate = "2099-12-31";
const futureExpenseId = ok(await a.rpc("create_expense", { ...args, p_spent_on: futureDate }));
const futureLedger = await read();
const futureExpense = futureLedger.expenses.find(({ id }) => id === futureExpenseId);
assert.equal(futureExpense.spent_on, futureDate);
assert.equal(futureExpense.amount_minor, 101);
const current = analyzeMonth(futureLedger.expenses.map((entry) => ({
  kind: "expense", date: entry.spent_on, amountMinor: entry.amount_minor,
  category: entry.category, payerId: entry.payer_id,
})), "2026-12", "2026-12-23", null);
assert.equal(current.totalMinor, 0);
ok(await a.rpc("delete_expense", { p_group_id: group, p_expense_id: futureExpenseId, p_revision: 1 }));
console.log("PASS future expense remains in ledger but outside current monthly actuals");
