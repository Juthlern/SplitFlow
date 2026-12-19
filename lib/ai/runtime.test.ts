import { afterEach, describe, expect, it, vi } from "vitest";
import type { GroupLedger } from "../supabase/ledger";
import type { createClient } from "../supabase/server";
import { analyzeMonth } from "../domain/analytics";
import { buildAnalyticsContext } from "./context";
import { generateReminder, initialInsight, readInsightInputs, refreshInsight } from "./runtime";

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), summarize: vi.fn(), draftReminder: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("../supabase/server", () => ({ createAiRuntimeClient: async () => ({ rpc: mocks.rpc }) }));
vi.mock("../reporting-calendar", () => ({ reportingCalendar: () => ({ today: "2026-04-04", timeZone: "UTC" }) }));
vi.mock("../supabase/budget-analytics", async () => {
  const { analyzeMonth } = await import("../domain/analytics");
  return { analyzeLedger: () => analyzeMonth([{ kind: "expense", date: "2026-04-01", amountMinor: 110, payerId: "id", category: "Кафе" }], "2026-04", "2026-04-04", null) };
});
vi.mock("./server", () => ({
  configuredAIProvider: () => ({ summarize: mocks.summarize, draftReminder: mocks.draftReminder }),
}));

const groupId = "6889dc4a-9c70-4e84-8659-86a94451ce52";
const data = {
  groupId, fingerprint: "a".repeat(64),
  context: buildAnalyticsContext(analyzeMonth([{ kind: "expense", date: "2026-04-01", amountMinor: 110, payerId: "id", category: "Кафе" }], "2026-04", "2026-04-04", null)),
};

function liveMode() {
  vi.stubEnv("AI_PROVIDER", "gigachat");
  vi.stubEnv("AI_ALLOW_ALL_GROUPS", "false");
  vi.stubEnv("AI_ALLOWED_GROUP_IDS", groupId);
  vi.stubEnv("AI_RUNTIME_KEY", "b".repeat(64));
}

afterEach(() => {
  vi.unstubAllEnvs();
  mocks.rpc.mockReset();
  mocks.summarize.mockReset();
  mocks.draftReminder.mockReset();
});

describe("reminder runtime", () => {
  const leaseId = "9c2a1382-52b0-4a2d-b949-9990db15ae77";
  const finish = { p_group_id: groupId, p_lease_id: leaseId, p_result: null };
  const generated = {
    status: "ok", source: "remote",
    text: JSON.stringify({ template: "[[NAME]], добрый день! Когда вам будет удобно вернуть [[AMOUNT]] за общие расходы?" }),
  };

  it("reserves shared quota, sends only the tone, fills locally and releases without caching", async () => {
    liveMode();
    vi.stubEnv("AI_APP_DAILY_LIMIT", "40");
    vi.stubEnv("AI_USER_DAILY_LIMIT", "5");
    vi.stubEnv("GIGACHAT_SCOPE", "GIGACHAT_API_PERS");
    mocks.rpc.mockResolvedValueOnce({ data: { status: "reserved", leaseId } }).mockResolvedValueOnce({ data: true });
    mocks.draftReminder.mockResolvedValueOnce(generated);
    expect(await generateReminder(groupId, "business", "Тестовая Мария", 5401)).toEqual({
      text: "Тестовая Мария, добрый день! Когда вам будет удобно вернуть 54,01 ₽ за общие расходы?",
      source: "gigachat",
    });
    expect(mocks.rpc).toHaveBeenNthCalledWith(1, "ai_reserve", {
      p_group_id: groupId, p_fingerprint: expect.stringMatching(/^[0-9a-f]{64}$/),
      p_app_limit: 40, p_user_limit: 5, p_parallel: 1,
    });
    expect(mocks.draftReminder).toHaveBeenCalledExactlyOnceWith("business");
    expect(mocks.rpc).toHaveBeenLastCalledWith("ai_finish", finish);
  });

  it.each([{ status: "timeout" }, { ...generated, text: "{}" }, { ...generated, source: "mock" }])(
    "falls back after an unusable provider result and releases the lease (%j)", async (result) => {
      liveMode();
      mocks.rpc.mockResolvedValueOnce({ data: { status: "reserved", leaseId } }).mockResolvedValueOnce({ data: true });
      mocks.draftReminder.mockResolvedValueOnce(result);
      expect(await generateReminder(groupId, "friendly", "Демо", 101)).toMatchObject({
        source: "template", text: expect.stringContaining("1,01 ₽"),
      });
      expect(mocks.rpc).toHaveBeenLastCalledWith("ai_finish", finish);
    },
  );

  it("uses the template outside the allowlist and when quota or concurrency blocks a call", async () => {
    liveMode();
    expect((await generateReminder("another", "neutral", "Демо", 101)).source).toBe("template");
    expect(mocks.rpc).not.toHaveBeenCalled();
    for (const status of ["quota", "busy"]) {
      mocks.rpc.mockResolvedValueOnce({ data: { status } });
      expect((await generateReminder(groupId, "neutral", "Демо", 101)).source).toBe("template");
    }
    expect(mocks.draftReminder).not.toHaveBeenCalled();
    expect(mocks.rpc).toHaveBeenCalledTimes(2);
  });

  it("can enable the provider for every group with an explicit owner setting", async () => {
    liveMode();
    vi.stubEnv("AI_ALLOW_ALL_GROUPS", "true");
    const otherGroup = "4c6a9c49-c5c5-4f2c-9d0b-9f2d26ed7d50";
    mocks.rpc.mockResolvedValueOnce({ data: { status: "quota" } });
    expect(await refreshInsight({ ...data, groupId: otherGroup })).toMatchObject({ source: "statistics" });
    expect(mocks.rpc).toHaveBeenCalledWith("ai_reserve", expect.objectContaining({ p_group_id: otherGroup }));
  });

  it("requires the runtime key even when the all-groups switch is enabled", async () => {
    liveMode();
    vi.stubEnv("AI_ALLOW_ALL_GROUPS", "true");
    vi.stubEnv("AI_RUNTIME_KEY", "");
    expect(await refreshInsight(data)).toMatchObject({ source: "statistics" });
    expect((await generateReminder(groupId, "neutral", "Демо", 101)).source).toBe("template");
    expect(mocks.rpc).not.toHaveBeenCalled();
    expect(mocks.summarize).not.toHaveBeenCalled();
    expect(mocks.draftReminder).not.toHaveBeenCalled();
  });
});

describe("assistant runtime", () => {
  it("uses a cache hit without dispatching a provider request", async () => {
    liveMode();
    const entry = {
      createdAt: "2026-04-04T00:00:00Z",
      result: { plan: { focus: "structure", recommendations: ["review_category"] } },
    };
    mocks.rpc.mockResolvedValueOnce({ data: entry }).mockResolvedValueOnce({ data: { status: "cached", entry } });
    expect(await initialInsight(data)).toMatchObject({ cached: true, source: "gigachat" });
    expect(await refreshInsight(data)).toMatchObject({ cached: true, source: "gigachat" });
    expect(mocks.summarize).not.toHaveBeenCalled();
  });

  it("releases the reservation and marks calculated fallback when the external provider fails", async () => {
    liveMode();
    const leaseId = "9c2a1382-52b0-4a2d-b949-9990db15ae77";
    mocks.rpc.mockResolvedValueOnce({ data: { status: "reserved", leaseId } }).mockResolvedValueOnce({ data: true });
    mocks.summarize.mockResolvedValueOnce({ status: "timeout" });
    const view = await refreshInsight(data);
    expect(view).toMatchObject({ cached: false, source: "statistics", notice: expect.stringMatching(/недоступен/) });
    expect(mocks.rpc).toHaveBeenLastCalledWith("ai_finish", { p_group_id: groupId, p_lease_id: leaseId, p_result: null });
  });

  it("enforces the live group gate and handles shared quota before provider invocation", async () => {
    liveMode();
    mocks.rpc.mockResolvedValue({ data: { status: "quota" } });
    expect(await refreshInsight({ ...data, groupId: "another" })).toMatchObject({ source: "statistics" });
    expect(mocks.rpc).not.toHaveBeenCalled();
    expect(await refreshInsight(data)).toMatchObject({ source: "statistics", notice: "Суточная квота AI исчерпана." });
    expect(mocks.summarize).not.toHaveBeenCalled();
  });

  it("hashes the group ledger revision even if the numerical aggregates are identical", async () => {
    liveMode();
    const query = { select: () => query, eq: () => query, maybeSingle: async () => ({ data: null, error: null }) };
    const client = { from: () => query } as unknown as Awaited<ReturnType<typeof createClient>>;
    const ledger: GroupLedger = {
      members: [{ id: "member", name: "Локальное имя" }], settlements: [],
      expenses: [{
        id: "expense", payer_id: "member", created_by: "member", amount_minor: 110, revision: 1,
        category: "Кафе", description: "непубличное описание", spent_on: "2026-04-01", splits: [],
      }],
    };
    const before = await readInsightInputs(client, groupId, ledger);
    const after = await readInsightInputs(client, groupId, { ...ledger, expenses: [{ ...ledger.expenses[0], revision: 2 }] });
    expect(before.context).toEqual(after.context);
    expect(before.fingerprint).not.toBe(after.fingerprint);
    expect(JSON.stringify(before.context)).not.toContain("Локальное имя");
  });
});
