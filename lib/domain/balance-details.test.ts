import { describe, expect, it } from "vitest";
import { balanceContributions, calculateBalanceDetails, type DetailedExpense, type DetailedSettlement } from "./balance-details";
import { suggestSettlements } from "./finance";

const expense: DetailedExpense = {
  id: "e1", date: "2026-12-19", category: "Продукты", payerId: "a", amountMinor: 100001,
  splits: [{ userId: "a", amountMinor: 50001 }, { userId: "b", amountMinor: 50000 }],
};
const settlement: DetailedSettlement = {
  id: "s1", date: "2026-12-20", fromUserId: "b", toUserId: "a", amountMinor: 20000,
};

describe("calculateBalanceDetails", () => {
  it("explains balances down to the kopeck with both expense and return effects", () => {
    const [a, b, c] = calculateBalanceDetails(["c", "a", "b"], [expense], [settlement]);
    expect(a).toMatchObject({ paidMinor: 100001, shareMinor: 50001, receivedMinor: 20000n, sentMinor: 0n, netMinor: 30000 });
    expect(b).toMatchObject({ paidMinor: 0, shareMinor: 50000, receivedMinor: 0n, sentMinor: 20000n, netMinor: -30000 });
    expect(a.entries.map((entry) => entry.deltaMinor)).toEqual([-20000, 50000]);
    expect(b.entries.map((entry) => entry.deltaMinor)).toEqual([20000, -50000]);
    expect(c).toMatchObject({ netMinor: 0, entries: [] });
    expect(suggestSettlements([a, b, c])).toEqual([{ fromUserId: "b", toUserId: "a", amountMinor: 30000 }]);
    for (const detail of [a, b, c]) {
      expect(detail.entries.reduce((sum, entry) => sum + BigInt(entry.deltaMinor), 0n)).toBe(BigInt(detail.netMinor));
    }
  });

  it("explains excess received returns even when the participant paid exactly their own share", () => {
    const bill = { ...expense, amountMinor: 1_000_000, splits: [{ userId: "a", amountMinor: 1_000_000 }] };
    const [a, b] = calculateBalanceDetails(["a", "b"], [bill], [
      { ...settlement, id: "s1", amountMinor: 500_000 },
      { ...settlement, id: "s2", fromUserId: "a", toUserId: "b", amountMinor: 500_000 },
      { ...settlement, id: "s3", amountMinor: 200_000 },
    ]);
    expect(a).toMatchObject({ paidMinor: 1_000_000, shareMinor: 1_000_000, sentMinor: 500_000n, receivedMinor: 700_000n, netMinor: -200_000 });
    expect(balanceContributions(a)).toEqual({ purchasesMinor: 0n, returnsMinor: -200_000n });
    expect(suggestSettlements([a, b])).toEqual([{ fromUserId: "a", toUserId: "b", amountMinor: 200_000 }]);
  });

  it("preserves historical allocation and includes a payer excluded from splits", () => {
    const [a, b, c] = calculateBalanceDetails(["a", "b", "c"], [
      { ...expense, amountMinor: 101, splits: [{ userId: "b", amountMinor: 101 }] },
    ]);
    expect(a.netMinor).toBe(101);
    expect(b.netMinor).toBe(-101);
    expect(c.entries).toEqual([]);
  });

  it("shows relevant zero-net entries rather than inventing debts", () => {
    const [a] = calculateBalanceDetails(["a"], [
      { ...expense, amountMinor: 1, splits: [{ userId: "a", amountMinor: 1 }] },
    ]);
    expect(a.netMinor).toBe(0);
    expect(a.entries).toHaveLength(1);
    expect(a.entries[0].deltaMinor).toBe(0);
  });

  it("keeps offsetting return totals exact beyond safe integer range", () => {
    const big = Number.MAX_SAFE_INTEGER;
    const returns = Array.from({ length: 4 }, (_, i): DetailedSettlement => ({
      id: String(i), date: "2026-12-20", fromUserId: i % 2 ? "a" : "b", toUserId: i % 2 ? "b" : "a", amountMinor: big,
    }));
    const [a] = calculateBalanceDetails(["a", "b"], [], returns);
    expect(a.netMinor).toBe(0);
    expect(a.sentMinor).toBe(2n * BigInt(big));
    expect(a.receivedMinor).toBe(2n * BigInt(big));
  });

  it("rejects malformed or out-of-group historical allocations", () => {
    expect(() => calculateBalanceDetails(["a"], [expense])).toThrow();
    expect(() => calculateBalanceDetails(["a", "b"], [{ ...expense, amountMinor: 1 }])).toThrow();
  });
});
