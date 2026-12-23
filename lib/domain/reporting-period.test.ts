import { describe, expect, it } from "vitest";
import { analyzeMonth } from "./analytics";
import { budgetAverageExplanation, expenseDateRelation, resolveBudgetPeriod } from "./reporting-period";

const today = "2026-12-23";
describe("expense date context", () => {
  it.each(["2026-12-24", "2027-01-20"])("warns for future dates: %s", (date) => {
    expect(expenseDateRelation(date, today)).toBe("future");
  });
  it("distinguishes current and historical dates", () => {
    expect(expenseDateRelation("2026-12-23", today)).toBe("current");
    expect(expenseDateRelation("2026-12-01", today)).toBe("current");
    expect(expenseDateRelation("2026-11-30", today)).toBe("past-period");
  });
  it("does not classify malformed dates as future expenses", () => {
    expect(expenseDateRelation("2026-02-30", today)).toBe("invalid");
    expect(expenseDateRelation("", today)).toBe("invalid");
  });
});
describe("budget period normalization", () => {
  it("defaults to the current period and preserves valid history", () => {
    expect(resolveBudgetPeriod(undefined, today)).toEqual({ month: "2026-12" });
    expect(resolveBudgetPeriod("2026-12", today)).toEqual({ month: "2026-12" });
    expect(resolveBudgetPeriod("2026-11", today)).toEqual({ month: "2026-11" });
  });
  it("explicitly identifies a future period", () => {
    expect(resolveBudgetPeriod("2027-01", today)).toEqual({ month: "2026-12", notice: "future" });
  });
  it.each([{ value: "2026-13" }, { value: "" }, { value: "2026-1" }, { value: ["2026-11", "2027-01"] }])("identifies malformed periods $value", ({ value }) => {
    expect(resolveBudgetPeriod(value, today)).toEqual({ month: "2026-12", notice: "invalid" });
  });
});
describe("budget average explanation", () => {
  const entry = { kind: "expense" as const, date: today, amountMinor: 100, category: "Кафе", payerId: "A" };
  it("retains a zero completed-day average when only today has spending", () => {
    const analytics = analyzeMonth([entry], "2026-12", today, null);
    expect(analytics.totalMinor).toBe(100);
    expect(analytics.averageDailyMinor).toBe(0);
    expect(budgetAverageExplanation(analytics)).toContain("Сегодняшние траты");
  });
  it("explains an unavailable average on the first day", () => {
    const analytics = analyzeMonth([{ ...entry, date: "2026-12-01" }], "2026-12", "2026-12-01", null);
    expect(analytics.averageDailyMinor).toBeNull();
    expect(budgetAverageExplanation(analytics)).toContain("первого завершённого дня");
  });
  it("explains that historical periods use all calendar days", () => {
    const analytics = analyzeMonth([], "2026-11", today, null);
    expect(budgetAverageExplanation(analytics)).toContain("все календарные дни");
  });
  it("preserves exclusion of expenses with future dates from actual month totals", () => {
    const analytics = analyzeMonth([entry, { ...entry, date: "2026-12-24", amountMinor: 500 }, { ...entry, date: "2027-01-20", amountMinor: 900 }], "2026-12", today, null);
    expect(analytics.totalMinor).toBe(100);
    expect(analytics.expenseCount).toBe(1);
  });
});
