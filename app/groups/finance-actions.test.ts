import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { saveExpense } from "./finance-actions";

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), requireUser: vi.fn(), redirect: vi.fn(), revalidatePath: vi.fn() }));
vi.mock("../../lib/supabase/auth", () => ({ requireUser: mocks.requireUser }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));

const a = "00000000-0000-4000-8000-000000000001";
const b = "00000000-0000-4000-8000-000000000002";
const groupId = "00000000-0000-4000-8000-000000000003";
const expenseId = "00000000-0000-4000-8000-000000000004";

function request(mode: string, valueA = "75", valueB = "25") {
  const form = new FormData();
  for (const [key, value] of Object.entries({ groupId, payer: a, category: "Кафе", description: "", date: "2026-12-22", amount: "1000", splitMode: mode,
    [`share-${a}`]: valueA, [`share-${b}`]: valueB })) form.set(key, value);
  form.append("members", b);
  form.append("members", a);
  return form;
}

describe("expense allocation server action", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubEnv("FLEXIBLE_SPLITS_ENABLED", "true");
    mocks.requireUser.mockResolvedValue({ supabase: { rpc: mocks.rpc }, userId: a });
    mocks.rpc.mockResolvedValue({ error: null });
    mocks.redirect.mockImplementation(() => { throw new Error("framework redirect"); });
  });
  afterEach(() => vi.unstubAllEnvs());
  it("calculates percentages on the server and sends exact kopecks", async () => {
    await expect(saveExpense({}, request("percentage"))).rejects.toThrow("framework redirect");
    expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith("create_expense_with_splits", expect.objectContaining({ p_amount_minor: 100000, p_member_ids: [a,b], p_share_amounts: [75000,25000] }));
  });
  it("explicitly updates equal allocations when feature is enabled", async () => {
    const form = request("equal");
    form.set("expenseId", expenseId); form.set("revision", "2");
    await expect(saveExpense({}, form)).rejects.toThrow("framework redirect");
    expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith("update_expense_with_splits", expect.objectContaining({ p_expense_id: expenseId, p_revision: 2, p_share_amounts: [50000,50000] }));
  });
  it("rejects malformed or incomplete allocations before RPC", async () => {
    expect(await saveExpense({}, request("percentage", "80", "25"))).toHaveProperty("error");
    expect(await saveExpense({}, request("exact", "750", "249.99"))).toHaveProperty("error");
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it("keeps the existing equal RPC and rejects custom mode while disabled", async () => {
    vi.stubEnv("FLEXIBLE_SPLITS_ENABLED", "false");
    expect(await saveExpense({}, request("percentage"))).toHaveProperty("error");
    expect(mocks.rpc).not.toHaveBeenCalled();
    await expect(saveExpense({}, request("equal"))).rejects.toThrow("framework redirect");
    expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith("create_expense", expect.objectContaining({ p_amount_minor: 100000 }));
  });
});
