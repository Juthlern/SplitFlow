import { describe, expect, it } from "vitest";
import { analyzeMonth, dateInTimeZone, isCivilDate, shiftMonth, type AnalyticsEntry } from "./analytics";

const expense = (date: string, amountMinor: number, category = "Продукты", payerId = "A"): AnalyticsEntry =>
  ({ kind: "expense", date, amountMinor, category, payerId });
const month = "2026-04";
const asOf = "2026-04-11";
const samples = [expense("2026-04-01", 400_000), expense("2026-04-10", 600_000, "Кафе", "B")];

describe("monthly statistics", () => {
  it("reports zero activity and a visible insufficient-data state with a budget", () => {
    const result = analyzeMonth([], month, asOf, 3_000_000);
    expect(result).toMatchObject({
      totalMinor: 0, averageDailyMinor: 0, categories: [], participants: [], forecast: { status: "insufficient" },
      budget: { limitMinor: 3_000_000, remainingMinor: 3_000_000, usageBasisPoints: 0n, threshold: null, exhaustion: null },
    });
    expect(result.trend[10]).toEqual({ date: asOf, actualMinor: 0, projectedMinor: null });
  });

  it("summarizes expenses with no budget and excludes settlements and dates outside the report", () => {
    const result = analyzeMonth([
      ...samples,
      expense("2026-03-31", 1_000),
      expense(asOf, 15, "Кафе", "B"),
      expense("2026-04-12", 666_000),
      expense("2026-05-01", 333_000),
      { kind: "settlement", date: asOf, amountMinor: 24_000_000 },
    ], month, asOf, null);
    expect(result).toMatchObject({
      totalMinor: 1_000_015, expenseCount: 3, averageDailyMinor: 100_000, budget: null,
      forecast: { status: "no_budget" },
      categories: [{ key: "Кафе", totalMinor: 600_015, count: 2 }, { key: "Продукты", totalMinor: 400_000, count: 1 }],
      participants: [{ key: "B", totalMinor: 600_015, count: 2 }, { key: "A", totalMinor: 400_000, count: 1 }],
    });
  });

  it.each([["2024-02", 29], ["2025-02", 28], ["2026-04", 30], ["2026-12", 31]])(
    "uses the civil month length for %s", (key, days) => {
      const result = analyzeMonth([], key, "2027-01-01", null);
      expect(result.days).toBe(days);
      expect(result.trend.at(-1)?.date).toBe(`${key}-${days}`);
    },
  );

  it("handles leap days, year boundaries and local dates without mixing time zones into stored dates", () => {
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(isCivilDate("2024-02-29")).toBe(true);
    expect(isCivilDate("2025-02-29")).toBe(false);
    const instant = new Date("2024-02-29T21:59:00Z");
    expect(dateInTimeZone(instant, "UTC")).toBe("2024-02-29");
    expect(dateInTimeZone(instant, "Asia/Yekaterinburg")).toBe("2024-03-01");
    expect(dateInTimeZone(new Date("2026-03-08T06:59:00Z"), "America/New_York")).toBe("2026-03-08");
    const result = analyzeMonth([expense("2024-02-29", 100), expense("2024-03-01", 500)], "2024-02", "2024-03-01", 200);
    expect(result).toMatchObject({ totalMinor: 100, forecast: { status: "closed" } });
  });

  it("compares equally long completed prefixes when both have enough observations", () => {
    const result = analyzeMonth([
      ...samples, expense("2026-03-02", 200_000), expense("2026-03-08", 300_000), expense("2026-03-11", 900_000),
    ], month, asOf, null);
    expect(result.comparison).toEqual({ days: 10, currentMinor: 1_000_000, previousMinor: 500_000, changeBasisPoints: 10_000n });
    expect(analyzeMonth([...samples, expense("2026-03-02", 500_000)], month, asOf, null).comparison).toBeNull();
  });

  it("rejects malformed, fractional, unsafe and overflowing monetary inputs", () => {
    for (const invalid of [
      expense("2026-04-31", 100), expense(asOf, 0), expense(asOf, 1.5),
      expense(asOf, Infinity), expense(asOf, Number.MAX_SAFE_INTEGER + 1), expense(asOf, 1, ""),
    ]) expect(() => analyzeMonth([invalid], month, asOf, null)).toThrow(RangeError);
    expect(() => analyzeMonth([expense(asOf, Number.MAX_SAFE_INTEGER), expense(asOf, 1)], month, asOf, null)).toThrow(/exceeds/);
    expect(() => analyzeMonth([], "2026-05", asOf, 100)).toThrow(/period/);
    expect(() => analyzeMonth([], month, asOf, -1)).toThrow(/positive/);
  });
});

describe("budget projection", () => {
  it("matches the PRD example, including the 80% crossing on day 24", () => {
    const result = analyzeMonth(samples, month, asOf, 3_000_000);
    expect(result.forecast).toEqual({ status: "available", projectedEndMinor: 3_000_000, expectedOverspendMinor: 0 });
    expect(result.budget).toMatchObject({
      threshold: { date: "2026-04-24", projected: true },
      exhaustion: { date: "2026-04-30", projected: true },
      recommendedDailyMinor: 100_000,
    });
  });

  it("adds only the excess over the daily run rate when today's actuals already exceed it", () => {
    const result = analyzeMonth([...samples, expense(asOf, 300_000)], month, asOf, 2_500_000);
    expect(result.forecast).toEqual({ status: "available", projectedEndMinor: 3_200_000, expectedOverspendMinor: 700_000 });
    expect(result.budget?.exhaustion).toEqual({ date: "2026-04-23", projected: true });
    expect(result.trend[10]).toEqual({ date: asOf, actualMinor: 1_300_000, projectedMinor: 1_300_000 });
    expect(result.trend[11]).toEqual({ date: "2026-04-12", actualMinor: null, projectedMinor: 1_400_000 });
  });

  it.each([[100, "reached", 0], [99, "exceeded", -1], [125, "warning", 25]])(
    "distinguishes actual utilization at a limit of %s", (limit, status, remaining) => {
      const result = analyzeMonth([expense(asOf, 100)], month, asOf, limit);
      expect(result.budget).toMatchObject({ status, remainingMinor: remaining, threshold: { date: asOf, projected: false } });
      expect(result.budget?.exhaustion).toEqual(limit <= 100 ? { date: asOf, projected: false } : null);
      expect(result.forecast.status).toBe("insufficient");
    },
  );

  it("requires three completed days and two active days; the first of a month has no average", () => {
    expect(analyzeMonth(samples, month, "2026-04-01", 2_000_000).averageDailyMinor).toBeNull();
    expect(analyzeMonth([expense("2026-04-01", 100), expense("2026-04-02", 100)], month, "2026-04-03", 1000).forecast.status).toBe("insufficient");
    expect(analyzeMonth([samples[0]], month, asOf, 2_000_000).forecast.status).toBe("insufficient");
  });

  it("rounds projections to kopecks, rounds the spending allowance down and uses exact crossing arithmetic", () => {
    const result = analyzeMonth([expense("2026-04-01", 2), expense("2026-04-02", 3)], month, "2026-04-04", 9);
    expect(result.averageDailyMinor).toBe(2);
    expect(result.budget).toMatchObject({ recommendedDailyMinor: 0, usageBasisPoints: 5556n, exhaustion: { date: "2026-04-06", projected: true } });
    expect(result.trend[4].projectedMinor).toBe(8);
    expect(result.forecast).toEqual({ status: "available", projectedEndMinor: 50, expectedOverspendMinor: 41 });
  });

  it("preserves actual figures when the forecast alone exceeds the safe range", () => {
    const result = analyzeMonth([
      expense("2026-04-01", 2_000_000_000_000_000),
      expense("2026-04-02", 2_000_000_000_000_000),
    ], month, "2026-04-04", Number.MAX_SAFE_INTEGER);
    expect(result.totalMinor).toBe(4_000_000_000_000_000);
    expect(result.forecast).toEqual({ status: "overflow" });
    expect(result.trend.every((point) => point.projectedMinor === null)).toBe(true);
  });
});
