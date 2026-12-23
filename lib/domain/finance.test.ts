import { describe, expect, it } from "vitest";
import {
  calculateBalances,
  splitEqually,
  suggestSettlements,
  type Expense,
} from "./finance";

const members = ["A", "B", "C"];
const expenses: readonly Expense[] = [
  { payerId: "A", amountMinor: 120_000, splits: splitEqually(120_000, members) },
  { payerId: "B", amountMinor: 60_000, splits: splitEqually(60_000, ["B", "C"]) },
];

const invalidAmounts = [0, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1];

describe("splitEqually", () => {
  it("allocates the rounding remainder by user ID and preserves the input", () => {
    const participants = Object.freeze(["C", "A", "B"]);
    expect(splitEqually(100, participants)).toEqual([
      { userId: "A", amountMinor: 34 },
      { userId: "B", amountMinor: 33 },
      { userId: "C", amountMinor: 33 },
    ]);
    expect(splitEqually(100, members)).toEqual(splitEqually(100, participants));
  });

  it("preserves a one-person expense and permits zero shares for tiny expenses", () => {
    expect(splitEqually(50, ["B"])).toEqual([{ userId: "B", amountMinor: 50 }]);
    expect(splitEqually(1, ["B", "A"])).toEqual([
      { userId: "A", amountMinor: 1 },
      { userId: "B", amountMinor: 0 },
    ]);
  });

  it("preserves the amount at the safe integer limit", () => {
    const amount = Number.MAX_SAFE_INTEGER;
    expect(splitEqually(amount, members).reduce((sum, split) => sum + split.amountMinor, 0))
      .toBe(amount);
  });

  it.each(invalidAmounts)("rejects an invalid amount (%s)", (amount) => {
    expect(() => splitEqually(amount, members)).toThrow(RangeError);
  });

  it("rejects empty participant lists, blank IDs and duplicate participants", () => {
    expect(() => splitEqually(100, [])).toThrow(/at least one/);
    expect(() => splitEqually(100, [" "])).toThrow(/non-empty/);
    expect(() => splitEqually(100, ["A", "A"])).toThrow(/duplicate/i);
  });
});

describe("calculateBalances", () => {
  it("matches the PRD example, including spending per payer and zero group net", () => {
    const balances = calculateBalances(members, expenses);
    expect(balances).toEqual([
      { userId: "A", paidMinor: 120_000, shareMinor: 40_000, netMinor: 80_000 },
      { userId: "B", paidMinor: 60_000, shareMinor: 70_000, netMinor: -10_000 },
      { userId: "C", paidMinor: 0, shareMinor: 70_000, netMinor: -70_000 },
    ]);
    expect(balances.reduce((sum, balance) => sum + balance.netMinor, 0)).toBe(0);
  });

  it("records C paying A, leaving expense totals intact", () => {
    const balances = calculateBalances(members, expenses, [
      { fromUserId: "C", toUserId: "A", amountMinor: 70_000 },
    ]);

    expect(balances.map(({ netMinor }) => netMinor)).toEqual([10_000, -10_000, 0]);
    const expenseTotals = ({ paidMinor, shareMinor }: (typeof balances)[number]) =>
      [paidMinor, shareMinor];
    expect(balances.map(expenseTotals))
      .toEqual(calculateBalances(members, expenses).map(expenseTotals));
  });

  it("returns zero for an added member and preserves historical shares", () => {
    expect(calculateBalances(["D", ...members], expenses)).toEqual([
      ...calculateBalances(members, expenses),
      { userId: "D", paidMinor: 0, shareMinor: 0, netMinor: 0 },
    ]);
  });

  it("handles empty groups and zero shares", () => {
    expect(calculateBalances([], [])).toEqual([]);
    expect(calculateBalances(["B", "A"], [
      { payerId: "A", amountMinor: 1, splits: splitEqually(1, ["B", "A"]) },
    ])).toEqual([
      { userId: "A", paidMinor: 1, shareMinor: 1, netMinor: 0 },
      { userId: "B", paidMinor: 0, shareMinor: 0, netMinor: 0 },
    ]);
  });

  it.each(invalidAmounts)("rejects an invalid expense or settlement amount (%s)", (amountMinor) => {
    expect(() => calculateBalances(members, [{ ...expenses[0], amountMinor }]))
      .toThrow(RangeError);
    expect(() => calculateBalances(members, [], [{ fromUserId: "B", toUserId: "A", amountMinor }]))
      .toThrow(RangeError);
  });

  it("rejects invalid recorded splits", () => {
    const expense: Expense = { payerId: "A", amountMinor: 100, splits: [] };
    expect(() => calculateBalances(members, [expense])).toThrow(/must sum/);
    expect(() => calculateBalances(members, [{
      ...expense,
      splits: [{ userId: "B", amountMinor: 99 }],
    }])).toThrow(/must sum/);
    expect(() => calculateBalances(members, [{
      ...expense,
      splits: [{ userId: "B", amountMinor: 110 }, { userId: "C", amountMinor: -10 }],
    }])).toThrow(RangeError);
    expect(() => calculateBalances(members, [{
      ...expense,
      splits: [{ userId: "B", amountMinor: 50 }, { userId: "B", amountMinor: 50 }],
    }])).toThrow(/duplicate/i);
  });

  it("checks group membership and rejects self-settlements", () => {
    expect(() => calculateBalances(members, [{ ...expenses[0], payerId: "D" }]))
      .toThrow(/unknown group member/i);
    expect(() => calculateBalances(members, [{
      ...expenses[0],
      splits: [{ userId: "D", amountMinor: expenses[0].amountMinor }],
    }])).toThrow(/unknown group member/i);
    expect(() => calculateBalances(members, [], [
      { fromUserId: "A", toUserId: "D", amountMinor: 100 },
    ])).toThrow(/unknown group member/i);
    expect(() => calculateBalances(members, [], [
      { fromUserId: "A", toUserId: "A", amountMinor: 100 },
    ])).toThrow(/different members/);
  });

  it("rejects aggregates above the safe integer limit", () => {
    const largeExpense: Expense = {
      payerId: "A",
      amountMinor: Number.MAX_SAFE_INTEGER,
      splits: splitEqually(Number.MAX_SAFE_INTEGER, ["B"]),
    };
    expect(() => calculateBalances(members, [largeExpense, largeExpense]))
      .toThrow(/safe integer range/);
  });
});

describe("suggestSettlements", () => {
  it("shows a 25 ruble residual after repaying 1000 of a 1025 ruble debt", () => {
    const bill = [{ payerId: "A", amountMinor: 205_000, splits: splitEqually(205_000, ["A", "B"]) }];
    expect(suggestSettlements(calculateBalances(["A", "B"], bill))).toEqual([
      { fromUserId: "B", toUserId: "A", amountMinor: 102_500 },
    ]);
    const result = calculateBalances(["A", "B"], bill, [{ fromUserId: "B", toUserId: "A", amountMinor: 100_000 }]);
    expect(result.map(({ netMinor }) => netMinor)).toEqual([2500, -2500]);
    expect(suggestSettlements(result)).toEqual([{ fromUserId: "B", toUserId: "A", amountMinor: 2500 }]);
  });
  it("closes every debt in the PRD example", () => {
    const transfers = suggestSettlements(calculateBalances(members, expenses));
    expect(transfers).toEqual([
      { fromUserId: "B", toUserId: "A", amountMinor: 10_000 },
      { fromUserId: "C", toUserId: "A", amountMinor: 70_000 },
    ]);
    expect(calculateBalances(members, expenses, transfers).map(({ netMinor }) => netMinor))
      .toEqual([0, 0, 0]);
  });

  it("pairs multiple debtors and creditors in user ID order", () => {
    const balances = [
      { userId: "D", netMinor: -60 },
      { userId: "B", netMinor: 70 },
      { userId: "C", netMinor: -40 },
      { userId: "A", netMinor: 30 },
    ];
    const expected = [
      { fromUserId: "C", toUserId: "A", amountMinor: 30 },
      { fromUserId: "C", toUserId: "B", amountMinor: 10 },
      { fromUserId: "D", toUserId: "B", amountMinor: 60 },
    ];
    expect(suggestSettlements(Object.freeze(balances))).toEqual(expected);
    expect(suggestSettlements([...balances].reverse())).toEqual(expected);
    expect(suggestSettlements([])).toEqual([]);
    expect(suggestSettlements([{ userId: "A", netMinor: 0 }])).toEqual([]);
  });

  it("checks net zero exactly at the safe integer limit", () => {
    const max = Number.MAX_SAFE_INTEGER;
    const balances = [
      { userId: "A", netMinor: max },
      { userId: "B", netMinor: 2 },
      { userId: "C", netMinor: -max },
      { userId: "D", netMinor: -2 },
    ];
    expect(suggestSettlements(balances)).toEqual([
      { fromUserId: "C", toUserId: "A", amountMinor: max },
      { fromUserId: "D", toUserId: "B", amountMinor: 2 },
    ]);
  });

  it("rejects unbalanced groups, duplicate users and fractional balances", () => {
    expect(() => suggestSettlements([{ userId: "A", netMinor: 1 }])).toThrow(/sum to zero/);
    expect(() => suggestSettlements([
      { userId: "A", netMinor: 1 },
      { userId: "A", netMinor: -1 },
    ])).toThrow(/duplicate/i);
    expect(() => suggestSettlements([{ userId: "A", netMinor: 1.5 }])).toThrow(RangeError);
  });
});

describe("overpayment of an outstanding debt", () => {
  it("reverses the direction without losing the excess or rounding", () => {
    const bill = [{ payerId: "A", amountMinor: 200_000, splits: splitEqually(200_000, ["A", "B"]) }];
    const balances = calculateBalances(["A", "B"], bill, [{ fromUserId: "B", toUserId: "A", amountMinor: 100_001 }]);
    expect(balances.map(({ netMinor }) => netMinor)).toEqual([-1, 1]);
    expect(suggestSettlements(balances)).toEqual([{ fromUserId: "A", toUserId: "B", amountMinor: 1 }]);
  });
});
