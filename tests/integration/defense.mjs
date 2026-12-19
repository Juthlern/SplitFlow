import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { calculateBalances } from "../../lib/domain/finance.ts";

const origin = "http://127.0.0.1:3000";
const endpoint = "http://127.0.0.1:55421";
assert.equal(process.env.APP_ORIGIN, origin);
assert.equal(process.env.NEXT_PUBLIC_SUPABASE_URL, endpoint);
assert.equal(process.env.AI_PROVIDER, "mock");
assert.equal(process.env.NODE_USE_ENV_PROXY, "1");
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
assert.ok(key);
const fixture = JSON.parse(readFileSync(".defense/accounts.json", "utf8"));
const run = randomBytes(5).toString("hex");

const decode = (value) => value.replace(/&(?:quot|amp|lt|gt|#39|#x27);/g, (entity) => ({
  "&quot;": '"', "&amp;": "&", "&lt;": "<", "&gt;": ">", "&#39;": "'", "&#x27;": "'",
})[entity]);
function attribute(markup, name) {
  const match = markup.match(new RegExp(`(?:^|\\s)${name}="([^"]*)"`));
  return match ? decode(match[1]) : null;
}

class Session {
  cookies = new Map();
  async request(path, init = {}) {
    const url = new URL(path, origin);
    assert.equal(url.origin, origin);
    const headers = new Headers(init.headers);
    if (this.cookies.size) headers.set("cookie", [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; "));
    const response = await fetch(url, { ...init, headers, redirect: "manual", signal: AbortSignal.timeout(30_000) });
    for (const cookie of response.headers.getSetCookie()) {
      const pair = cookie.split(";", 1)[0];
      const index = pair.indexOf("=");
      const name = pair.slice(0, index);
      const value = pair.slice(index + 1);
      if (!value || /max-age=0(?:;|$)/i.test(cookie)) this.cookies.delete(name);
      else this.cookies.set(name, value);
    }
    return response;
  }
  async page(path) {
    const response = await this.request(path);
    assert.equal(response.status, 200, `Page failed: ${path}`);
    const html = await response.text();
    for (const [markup] of html.matchAll(/<(?:script|img|source|iframe|link)\b[^>]*>/gi)) {
      const resource = attribute(markup, markup.startsWith("<link") ? "href" : "src");
      if (resource && /^(?:https?:)?\/\//i.test(resource)) {
        assert.equal(new URL(resource, origin).origin, origin, "External browser asset detected.");
      }
    }
    return html;
  }
  async submit(path, label, fields = {}) {
    const html = await this.page(path);
    const forms = [...html.matchAll(/<form\b[^>]*>[\s\S]*?<\/form>/g)].map((match) => match[0]);
    const form = forms.find((markup) => markup.includes(label));
    assert.ok(form, `Missing form: ${label}`);
    const data = new FormData();
    for (const [input] of form.matchAll(/<input\b[^>]*>/g)) {
      if (attribute(input, "type") !== "hidden") continue;
      const name = attribute(input, "name");
      if (name) data.append(name, attribute(input, "value") ?? "");
    }
    assert.ok([...data.keys()].some((name) => name.startsWith("$ACTION_")), "Missing server action form fields.");
    for (const [name, value] of Object.entries(fields)) {
      data.delete(name);
      for (const item of Array.isArray(value) ? value : [value]) data.append(name, item);
    }
    return this.request(path, { method: "POST", headers: { origin }, body: data });
  }
  async login(account) {
    const response = await this.submit("/login", "Войти", { email: account.email, password: account.password });
    expectRedirect(response, "/groups");
    assert.match(await this.page("/groups"), /Мои группы/);
  }
}

function expectRedirect(response, path) {
  assert.equal(response.status, 303, `Expected server action redirect: ${path}`);
  const destination = new URL(response.headers.get("location") ?? "", origin);
  assert.equal(destination.origin, origin);
  assert.ok(destination.pathname === path || destination.pathname.startsWith(path + "/"), `Unexpected redirect: ${destination.pathname}`);
  return destination.pathname;
}
function ok({ data, error }) {
  if (error) throw new Error(`Local API check failed (${error.code ?? error.status ?? "unknown"}).`);
  return data;
}
async function apiLogin(account) {
  const supabase = createClient(endpoint, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const auth = ok(await supabase.auth.signInWithPassword({ email: account.email, password: account.password }));
  assert.equal(auth.user.id, account.id);
  return supabase;
}

// Verify that the process-level egress restriction is active. No account data is sent.
await assert.rejects(fetch("https://example.com", { signal: AbortSignal.timeout(3_000) }));
const authSettings = await fetch(endpoint + "/auth/v1/settings", { headers: { apikey: key }, signal: AbortSignal.timeout(10_000) });
assert.equal(authSettings.status, 200);
const settings = await authSettings.json();
assert.equal(settings.external.email, true);
assert.equal(settings.mailer_autoconfirm, false);
const guest = new Session();
assert.equal((await guest.request("/groups")).status, 307);
assert.equal((await guest.page("/login")).includes("Продолжить с Google"), false);
assert.match(await guest.page("/register"), /Зарегистрироваться/);
const [a, b, outsider] = [new Session(), new Session(), new Session()];
await Promise.all([a.login(fixture.owner), b.login(fixture.member), outsider.login(fixture.outsider)]);
const [ownerApi, memberApi, outsiderApi] = await Promise.all([fixture.owner, fixture.member, fixture.outsider].map(apiLogin));
console.log("PASS local real Auth (three independent sessions), protected route and blocked external HTTP(S).");

const groupName = `Проверка защиты ${run}`;
const groupPath = expectRedirect(await a.submit("/groups", "Создать", { name: groupName }), "/groups");
const groupId = groupPath.split("/").at(-1);
assert.match(groupId, /^[0-9a-f-]{36}$/);
const inviteResponse = await a.submit(groupPath + "/manage", "Создать код на 7 дней");
assert.equal(inviteResponse.status, 200);
const inviteHtml = await inviteResponse.text();
const invite = inviteHtml.match(/<code[^>]*>([0-9a-f]{64})<\/code>/)?.[1];
assert.ok(invite, "Invitation code not rendered.");
assert.match(inviteHtml, /<div role="status"[^>]*><p>Скопируйте код приглашения/);
assert.match(inviteHtml, /<button[^>]*type="button"[^>]*aria-label="Скопировать код приглашения"/);
expectRedirect(await b.submit("/groups", "Вступить", { code: invite }), groupPath);
const read = async (viewer = ownerApi) => ok(await viewer.rpc("group_ledger", { p_group_id: groupId }));
assert.equal((await read()).members.length, 2);
assert.equal(await read(outsiderApi), null);
assert.ok(!(await outsider.page("/groups")).includes(groupName));
const blockedPage = await outsider.request(groupPath);
assert.ok(blockedPage.status === 404 || (await blockedPage.text()).includes("Страница не найдена"));
assert.deepEqual(ok(await outsiderApi.from("expenses").select("id").eq("group_id", groupId)), []);
console.log("PASS group creation, invitation, joining and outsider Data API / page isolation.");

const today = new Date();
const month = today.toISOString().slice(0, 7);
const date = (day) => `${month}-${String(Math.min(day, today.getUTCDate())).padStart(2, "0")}`;
const baseExpense = { amount: "101.01", category: "Продукты", payer: fixture.owner.id,
  description: "Синтетический контроль", date: date(1), members: [fixture.owner.id, fixture.member.id] };
expectRedirect(await a.submit(groupPath + "/expenses/new", "Сохранить расход", baseExpense), groupPath + "/expenses");
let ledger = await read();
const first = ledger.expenses[0];
assert.deepEqual(first.splits.map((split) => split.amountMinor).sort((a, b) => a - b), [5050, 5051]);
const editPath = groupPath + "/expenses/" + first.id + "/edit";
const deniedEdit = await b.request(editPath);
const deniedEditHtml = await deniedEdit.text();
assert.ok(deniedEdit.status === 404 || deniedEditHtml.includes("Страница не найдена"));
assert.ok(!deniedEditHtml.includes("Сохранить расход"));
assert.equal((await memberApi.rpc("update_expense", {
  p_group_id: groupId, p_expense_id: first.id, p_revision: 1, p_payer_id: fixture.owner.id,
  p_amount_minor: 12000, p_member_ids: [fixture.owner.id, fixture.member.id],
  p_category: "Продукты", p_spent_on: date(1), p_description: "Denied",
})).error?.code, "42501");
expectRedirect(await a.submit(editPath, "Сохранить расход", { ...baseExpense, amount: "120.00" }), groupPath + "/expenses");
expectRedirect(await a.submit(groupPath + "/expenses/new", "Сохранить расход", { ...baseExpense, amount: "300.00", category: "Транспорт", date: date(2) }), groupPath + "/expenses");
ledger = await read();
assert.equal(ledger.expenses.reduce((sum, expense) => sum + expense.amount_minor, 0), 42_000);
assert.equal(ledger.expenses.find((expense) => expense.id === first.id).revision, 2);
assert.deepEqual((await read(memberApi)).expenses, ledger.expenses);
assert.deepEqual(ok(await outsiderApi.from("expenses").select("id").eq("group_id", groupId)), []);
console.log("PASS expense creation, exact kopeck rounding, edit, historical splits and creator restriction.");

expectRedirect(await a.submit(groupPath, "Сохранить бюджет", { amount: "1000.00", month }), groupPath);
const budget = ok(await ownerApi.from("budgets").select("limit_minor").eq("group_id", groupId).single());
assert.equal(budget.limit_minor, 100_000);
assert.equal((await memberApi.rpc("set_budget", { p_group_id: groupId, p_month: month + "-01", p_limit_minor: 1 })).error?.code, "42501");
const overview = await a.page(groupPath);
for (const label of ["Расходы группы", "Месячный бюджет", "Прогноз"]) assert.ok(overview.includes(label));
if (today.getUTCDate() >= 4) assert.ok(overview.includes("Прогноз к концу месяца"));
assert.match(await b.page(groupPath + "/debts"), /Кто кому должен/);
expectRedirect(await b.submit(groupPath + "/debts", "Записать возврат", {
  from: fixture.member.id, to: fixture.owner.id, amount: "50.00", date: today.toISOString().slice(0, 10),
}), groupPath + "/debts");
ledger = await read();
const balances = calculateBalances(
  ledger.members.map(({ id }) => id),
  ledger.expenses.map(({ payer_id, amount_minor, splits }) => ({ payerId: payer_id, amountMinor: amount_minor, splits })),
  ledger.settlements.map(({ from_user_id, to_user_id, amount_minor }) => ({ fromUserId: from_user_id, toUserId: to_user_id, amountMinor: amount_minor })),
);
assert.equal(balances.find(({ userId }) => userId === fixture.owner.id).netMinor, 16_000);
assert.equal(balances.find(({ userId }) => userId === fixture.member.id).netMinor, -16_000);
assert.equal(ledger.expenses.reduce((sum, expense) => sum + expense.amount_minor, 0), 42_000);
console.log("PASS owner budget, dashboard, forecast section, settlement and recalculated balances.");

assert.match(await a.page(groupPath + "/insights"), /AI/);
const insight = await a.request("/api/insights", { method: "POST", headers: { origin, "content-type": "application/json" }, body: JSON.stringify({ type: "analyze", groupId }) });
assert.equal(insight.status, 200);
const insightData = (await insight.json()).insight;
assert.equal(insightData.source, "mock");
assert.ok(insightData.recommendations.length > 0);
const crossOrigin = await a.request("/api/insights", { method: "POST", headers: { origin: "https://outside.example.org", "content-type": "application/json" }, body: JSON.stringify({ type: "analyze", groupId }) });
assert.equal(crossOrigin.status, 403);
const reminder = await a.request("/api/insights", { method: "POST", headers: { origin, "content-type": "application/json" },
  body: JSON.stringify({ type: "remind", groupId, debtorId: fixture.member.id, tone: "neutral" }) });
assert.equal(reminder.status, 200);
const draft = await reminder.json();
assert.equal(draft.source, "template");
assert.ok(draft.text.includes(fixture.member.name));
const forbidden = await outsider.request("/api/insights", { method: "POST", headers: { origin, "content-type": "application/json" }, body: JSON.stringify({ type: "analyze", groupId }) });
assert.equal(forbidden.status, 404);
const extra = ledger.expenses.find((expense) => expense.id !== first.id);
expectRedirect(await a.submit(groupPath + "/expenses/" + extra.id + "/edit", "Подтвердить удаление"), groupPath + "/expenses");
assert.equal((await read()).expenses.length, 1);
assert.deepEqual(ok(await ownerApi.from("expense_splits").select("expense_id").eq("expense_id", extra.id)), []);
expectRedirect(await a.submit("/groups", "Выйти"), "/login");
assert.equal((await a.request("/groups")).status, 307);
assert.match(await b.page("/groups"), /Мои группы/);
console.log("PASS mock AI, template reminder, outsider rejection, expense deletion and independent sign-out.");
