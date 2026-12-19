import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

const endpoint = "http://127.0.0.1:55421";
const fixturePath = ".defense/accounts.json";
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const adminKey = process.env.SPLITFLOW_LOCAL_ADMIN_KEY;
assert.equal(process.env.NEXT_PUBLIC_SUPABASE_URL, endpoint, "Defense data requires the dedicated local API.");
assert.ok(key && adminKey, "Local API keys required.");

const options = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(endpoint, adminKey, options);
const publicClient = () => createClient(endpoint, key, options);

function checked({ data, error }) {
  if (error) throw new Error(`Local API operation failed (${error.code ?? error.status ?? "unknown"}).`);
  return data;
}

async function login(account) {
  const client = publicClient();
  const data = await client.auth.signInWithPassword({ email: account.email, password: account.password });
  return data.error ? null : client;
}

async function existingFixture() {
  if (!existsSync(fixturePath)) return false;
  const fixture = JSON.parse(readFileSync(fixturePath, "utf8"));
  const client = await login(fixture.owner);
  if (!client) return false;
  const response = await client.rpc("group_ledger", { p_group_id: fixture.groupId });
  return !response.error && Boolean(response.data);
}

async function seed() {
  if (await existingFixture()) {
    console.log("Existing local demonstration group is ready.");
    return;
  }
  const run = randomBytes(6).toString("hex");
  async function account(role, name) {
    const email = `defense-${role}-${run}@example.org`;
    const password = randomBytes(24).toString("base64url");
    // Admin access is used only to provision confirmed, disposable Auth identities.
    const { user } = checked(await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { display_name: name } }));
    return { id: user.id, email, password, name };
  }
  const owner = await account("owner", "Демо Анна");
  const member = await account("member", "Демо Борис");
  const outsider = await account("outsider", "Демо Вера");
  const [a, b, c] = await Promise.all([owner, member, outsider].map(login));
  assert.ok(a && b && c, "Synthetic user login failed.");
  const groupId = checked(await a.rpc("create_group", { p_name: "Демонстрационная поездка" }));
  const invite = checked(await a.rpc("create_invite", { p_group_id: groupId }));
  checked(await b.rpc("join_group", { p_code: invite }));
  checked(await c.rpc("create_group", { p_name: "Другая демонстрационная группа" }));

  const today = new Date();
  const currentMonth = today.toISOString().slice(0, 7);
  const date = (day) => `${currentMonth}-${String(Math.max(1, Math.min(today.getUTCDate(), day))).padStart(2, "0")}`;
  for (const [client, payer, amount, category, day] of [
    [a, owner, 120_000, "Продукты", 1],
    [a, owner, 80_000, "Транспорт", 2],
    [b, member, 30_000, "Кафе", 3],
  ]) {
    checked(await client.rpc("create_expense", {
      p_group_id: groupId, p_payer_id: payer.id, p_amount_minor: amount,
      p_member_ids: [owner.id, member.id], p_category: category, p_spent_on: date(day), p_description: "Синтетический расход",
    }));
  }
  checked(await b.rpc("record_settlement", {
    p_id: randomUUID(), p_group_id: groupId, p_from_user_id: member.id, p_to_user_id: owner.id,
    p_amount_minor: 20_000, p_settled_on: today.toISOString().slice(0, 10),
  }));
  checked(await a.rpc("set_budget", { p_group_id: groupId, p_month: `${currentMonth}-01`, p_limit_minor: 300_000 }));
  // Credentials are generated at setup time and kept in the ignored local directory.
  writeFileSync(fixturePath, JSON.stringify({ run, groupId, owner, member, outsider }, null, 2), { mode: 0o600 });
  console.log("Created three local Auth accounts and seeded the demonstration via authenticated RPCs.");
}

await seed();
