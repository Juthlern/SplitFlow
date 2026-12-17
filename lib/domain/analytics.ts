const dayMs = 86_400_000;
const limit = BigInt(Number.MAX_SAFE_INTEGER);

export type AnalyticsEntry =
  | { kind: "expense"; date: string; amountMinor: number; category: string; payerId: string }
  | { kind: "settlement"; date: string; amountMinor: number };

export function isCivilDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000")) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function isMonth(value: string): boolean {
  return /^\d{4}-\d{2}$/.test(value) && isCivilDate(`${value}-01`);
}

export function shiftMonth(month: string, offset: -1 | 1): string | null {
  if (!isMonth(month)) throw new RangeError("Invalid calendar month.");
  const date = new Date(`${month}-01T00:00:00.000Z`);
  date.setUTCMonth(date.getUTCMonth() + offset);
  const result = date.toISOString().slice(0, 7);
  return isMonth(result) ? result : null;
}

export function dateInTimeZone(instant: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en", {
    timeZone, year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(instant);
  const part = (type: string) => parts.find((part) => part.type === type)?.value;
  return `${part("year")?.padStart(4, "0")}-${part("month")}-${part("day")}`;
}

function daysInMonth(month: string) {
  const first = new Date(`${month}-01T00:00:00.000Z`);
  const next = new Date(first);
  next.setUTCMonth(next.getUTCMonth() + 1);
  return (next.getTime() - first.getTime()) / dayMs;
}

function minor(value: number) {
  if (!Number.isSafeInteger(value) || value <= 0) throw new RangeError("Expected positive integer kopecks.");
  return BigInt(value);
}

function safeNumber(value: bigint) {
  if (value > limit || value < -limit) throw new RangeError("Analytics total exceeds the safe integer range.");
  return Number(value);
}

function round(numerator: bigint, denominator: bigint): bigint {
  if (numerator < 0n) return -round(-numerator, denominator);
  return (numerator + denominator / 2n) / denominator;
}

type SpendBucket = { key: string; totalMinor: number; count: number };
type TrendPoint = { date: string; actualMinor: number | null; projectedMinor: number | null };
export type Forecast =
  | { status: "no_budget" | "closed" | "insufficient" | "overflow" }
  | { status: "available"; projectedEndMinor: number; expectedOverspendMinor: number };

export type BudgetAnalytics = {
  month: string;
  asOf: string;
  days: number;
  completedDays: number;
  completedSpendingDays: number;
  totalMinor: number;
  expenseCount: number;
  averageDailyMinor: number | null;
  categories: SpendBucket[];
  participants: SpendBucket[];
  trend: TrendPoint[];
  comparison: { days: number; currentMinor: number; previousMinor: number; changeBasisPoints: bigint } | null;
  budget: {
    limitMinor: number;
    remainingMinor: number;
    usageBasisPoints: bigint;
    status: "under" | "warning" | "reached" | "exceeded";
    threshold: { date: string; projected: boolean } | null;
    exhaustion: { date: string; projected: boolean } | null;
    recommendedDailyMinor: number | null;
  } | null;
  forecast: Forecast;
};

function addToBucket(buckets: Map<string, { amount: bigint; count: number }>, key: string, amount: bigint) {
  const bucket = buckets.get(key) ?? { amount: 0n, count: 0 };
  buckets.set(key, { amount: bucket.amount + amount, count: bucket.count + 1 });
}

function ranked(buckets: Map<string, { amount: bigint; count: number }>): SpendBucket[] {
  return Array.from(buckets, ([key, value]) => ({
    key, totalMinor: safeNumber(value.amount), count: value.count,
  })).sort((a, b) => b.totalMinor - a.totalMinor || (a.key === b.key ? 0 : a.key < b.key ? -1 : 1));
}

const sum = (values: bigint[]) => values.reduce((total, value) => total + value, 0n);
const activeDays = (values: bigint[]) => values.filter((value) => value > 0n).length;
const enough = (values: bigint[]) => values.length >= 3 && activeDays(values) >= 2;
const calendarDate = (month: string, day: number) => `${month}-${String(day).padStart(2, "0")}`;

export function analyzeMonth(
  entries: readonly AnalyticsEntry[], month: string, asOf: string, budgetMinor: number | null,
): BudgetAnalytics {
  if (!isMonth(month) || !isCivilDate(asOf) || month > asOf.slice(0, 7)) {
    throw new RangeError("Invalid analytics period.");
  }
  const budgetAmount = budgetMinor === null ? null : minor(budgetMinor);
  const days = daysInMonth(month);
  const current = month === asOf.slice(0, 7);
  const lastActual = current ? Number(asOf.slice(8)) : days;
  const completedDays = current ? lastActual - 1 : days;
  const previousMonth = shiftMonth(month, -1);
  const previousDays = previousMonth ? Math.min(completedDays, daysInMonth(previousMonth)) : 0;
  const daily: bigint[] = Array(days).fill(0n);
  const previous: bigint[] = Array(previousDays).fill(0n);
  const categories = new Map<string, { amount: bigint; count: number }>();
  const participants = new Map<string, { amount: bigint; count: number }>();
  let expenseCount = 0;
  for (const entry of entries) {
    if (entry.kind === "settlement") continue;
    if (entry.kind !== "expense" || !isCivilDate(entry.date)
      || typeof entry.category !== "string" || !entry.category.trim()
      || typeof entry.payerId !== "string" || !entry.payerId.trim()) {
      throw new RangeError("Invalid expense analytics data.");
    }
    const amount = minor(entry.amountMinor);
    const entryMonth = entry.date.slice(0, 7);
    const day = Number(entry.date.slice(8));
    if (entryMonth === month && day <= lastActual) {
      daily[day - 1] += amount;
      addToBucket(categories, entry.category.trim(), amount);
      addToBucket(participants, entry.payerId, amount);
      expenseCount++;
    } else if (entryMonth === previousMonth && day <= previousDays) {
      previous[day - 1] += amount;
    }
  }

  const total = sum(daily);
  const completed = daily.slice(0, completedDays);
  const spentBeforeToday = sum(completed);
  const divisor = BigInt(completedDays);
  const todayExtra = current && daily[completedDays] * divisor > spentBeforeToday
    ? daily[completedDays] * divisor - spentBeforeToday : 0n;

  const comparable = daily.slice(0, previousDays);
  const comparison = enough(comparable) && enough(previous) ? (() => {
    const currentMinor = sum(comparable);
    const previousMinor = sum(previous);
    return {
      days: previousDays, currentMinor: safeNumber(currentMinor), previousMinor: safeNumber(previousMinor),
      changeBasisPoints: round((currentMinor - previousMinor) * 10_000n, previousMinor),
    };
  })() : null;

  const projectedNumerator = (day: number) => spentBeforeToday * BigInt(day) + todayExtra;
  const projectedEnd = budgetAmount !== null && current && enough(completed)
    ? round(projectedNumerator(days), divisor) : null;
  const canForecast = projectedEnd !== null && projectedEnd <= limit;
  let cumulative = 0n;
  const trend: TrendPoint[] = daily.map((amount, index) => {
    const day = index + 1;
    cumulative += amount;
    return {
      date: calendarDate(month, day),
      actualMinor: day <= lastActual ? safeNumber(cumulative) : null,
      // Start the dashed line at the last recorded amount.
      projectedMinor: canForecast && day >= lastActual
        ? day === lastActual ? safeNumber(cumulative) : safeNumber(round(projectedNumerator(day), divisor))
        : null,
    };
  });
  function crossing(target: bigint) {
    const actual = trend.find((point) => point.actualMinor !== null && BigInt(point.actualMinor) >= target);
    if (actual) return { date: actual.date, projected: false };
    if (canForecast) {
      const forecast = trend.find((_point, i) => i + 1 >= lastActual && projectedNumerator(i + 1) >= target * divisor);
      if (forecast) return { date: forecast.date, projected: true };
    }
    return null;
  }

  const totalMinor = safeNumber(total);
  const budget: BudgetAnalytics["budget"] = budgetAmount === null ? null : {
    limitMinor: safeNumber(budgetAmount), remainingMinor: safeNumber(budgetAmount - total),
    usageBasisPoints: round(total * 10_000n, budgetAmount),
    status: total > budgetAmount ? "exceeded" : total === budgetAmount ? "reached" : total * 5n >= budgetAmount * 4n ? "warning" : "under",
    threshold: crossing((budgetAmount * 4n + 4n) / 5n), exhaustion: crossing(budgetAmount),
    recommendedDailyMinor: current ? safeNumber((total < budgetAmount ? budgetAmount - total : 0n) / BigInt(days - completedDays)) : null,
  };
  let forecast: Forecast;
  if (budgetAmount === null) forecast = { status: "no_budget" };
  else if (!current) forecast = { status: "closed" };
  else if (projectedEnd === null) forecast = { status: "insufficient" };
  else if (!canForecast) forecast = { status: "overflow" };
  else {
    forecast = {
      status: "available", projectedEndMinor: safeNumber(projectedEnd),
      expectedOverspendMinor: safeNumber(projectedEnd > budgetAmount ? projectedEnd - budgetAmount : 0n),
    };
  }
  return {
    month, asOf, days, completedDays, completedSpendingDays: activeDays(completed),
    totalMinor, expenseCount, averageDailyMinor: completedDays ? safeNumber(round(spentBeforeToday, divisor)) : null,
    categories: ranked(categories), participants: ranked(participants), trend, comparison, budget, forecast,
  };
}
