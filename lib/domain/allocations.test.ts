import { describe, expect, it } from "vitest";
import { allocateExpense, initialSplitMode, parseHundredths } from "./allocations";

const values = (a: string, b: string) => new Map([["A", a], ["B", b]]);
const members = ["B", "A"];

describe("flexible expense allocation", () => {
  it("divides 1000 rubles 75/25 and preserves order independence", () => {
    const expected = [{ userId: "A", amountMinor: 75000 }, { userId: "B", amountMinor: 25000 }];
    expect(allocateExpense(100000, members, "percentage", values("75", "25"))).toEqual(expected);
    expect(allocateExpense(100000, ["A", "B"], "percentage", values("75", "25"))).toEqual(expected);
  });
  it("rounds one kopeck by largest remainder and breaks ties by id", () => {
    expect(allocateExpense(1, members, "percentage", values("25", "75"))).toEqual([{ userId: "A", amountMinor: 0 }, { userId: "B", amountMinor: 1 }]);
    expect(allocateExpense(1, members, "percentage", values("50", "50"))).toEqual([{ userId: "A", amountMinor: 1 }, { userId: "B", amountMinor: 0 }]);
  });
  it("validates exact custom amounts and rejects incomplete or excess totals", () => {
    expect(allocateExpense(100001, members, "exact", values("750,01", "250"))).toEqual([{ userId: "A", amountMinor: 75001 }, { userId: "B", amountMinor: 25000 }]);
    expect(allocateExpense(100001, members, "exact", values("750", "250"))).toBeNull();
    expect(allocateExpense(100000, members, "exact", values("750,01", "250"))).toBeNull();
    expect(allocateExpense(100000, members, "exact", values("", "1000"))).toBeNull();
    expect(allocateExpense(100000, members, "exact", values("0", "1000"))?.[0].amountMinor).toBe(0);
  });
  it("rejects incorrect percentages, duplicates and fractional precision", () => {
    expect(allocateExpense(100000, members, "percentage", values("74.99", "25"))).toBeNull();
    expect(allocateExpense(100000, members, "percentage", values("75.001", "24.999"))).toBeNull();
    expect(allocateExpense(100000, ["A", "A"], "percentage", values("50", "50"))).toBeNull();
    expect(allocateExpense(100000, members, "percentage", values("-1", "101"))).toBeNull();
  });
  it("preserves safe integer amount and historic uneven shares", () => {
    const amount = Number.MAX_SAFE_INTEGER;
    const splits = allocateExpense(amount, members, "percentage", values("99.99", "0.01"))!;
    expect(splits.reduce((sum, row) => sum + BigInt(row.amountMinor), 0n)).toBe(BigInt(amount));
    expect(initialSplitMode(amount, splits)).toBe("exact");
    expect(initialSplitMode(1, [{ userId: "A", amountMinor: 1 }, { userId: "B", amountMinor: 0 }])).toBe("equal");
  });
  it("parses zero, decimal separator and rejects exponent/fractional cents", () => {
    expect(parseHundredths("0,00")).toBe(0);
    expect(parseHundredths("25.75")).toBe(2575);
    expect(parseHundredths("1e3")).toBeNull();
    expect(parseHundredths("1.234")).toBeNull();
    expect(parseHundredths("90071992547409.92")).toBeNull();
  });
});
