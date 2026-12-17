import { afterEach, describe, expect, it, vi } from "vitest";
import type { GroupLedger } from "../supabase/ledger";
import type { createClient } from "../supabase/server";
import { analyzeMonth } from "../domain/analytics";
import { buildAnalyticsContext } from "./context";
import { initialInsight, readInsightInputs, refreshInsight } from "./runtime";

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), summarize: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("../supabase/server", () => ({ createAiRuntimeClient: async () => ({ rpc: mocks.rpc }) }));
vi.mock("../reporting-calendar", () => ({ reportingCalendar: () => ({ today: "2026-04-04", timeZone: "UTC" }) }));
vi.mock("../supabase/budget-analytics", async () => {
  const { analyzeMonth } = await import("../domain/analytics");
  return { analyzeLedger: () => analyzeMonth([{ kind: "expense", date: "2026-04-01", amountMinor: 110, payerId: "id", category: "Кафе" }], "2026-04", "2026-04-04", null) };
});
vi.mock("./server", () => ({ configuredAIProvider: () => ({ summarize: mocks.summarize }) }));

const groupId = "6889dc4a-9c70-4e84-8659-86a94451ce52";
const data = {
  groupId, fingerprint: "a".repeat(64),
  context: buildAnalyticsContext(analyzeMonth([{ kind: "expense", date: "2026-04-01", amountMinor: 110, payerId: "id", category: "Кафе" }], "2026-04", "2026-04-04", null)),
};

function liveMode() {
  vi.stubEnv("AI_PROVIDER", "gigachat");
  vi.stubEnv("AI_ALLOWED_GROUP_IDS", groupId);
  vi.stubEnv("AI_RUNTIME_KEY", "b".repeat(64));
}

afterEach(() => {
  vi.unstubAllEnvs();
  mocks.rpc.mockReset();
  mocks.summarize.mockReset();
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
