import { isCivilDate, isMonth, type BudgetAnalytics } from "./analytics";

export type ExpenseDateRelation = "invalid" | "future" | "past-period" | "current";
export function expenseDateRelation(date: string, today: string): ExpenseDateRelation {
  if (!isCivilDate(date) || !isCivilDate(today)) return "invalid";
  if (date > today) return "future";
  return date.slice(0, 7) === today.slice(0, 7) ? "current" : "past-period";
}

export type BudgetPeriodNotice = "future" | "invalid";
export function resolveBudgetPeriod(requested: unknown, today: string): { month: string; notice?: BudgetPeriodNotice } {
  if (!isCivilDate(today)) throw new RangeError("Invalid reporting date.");
  const current = today.slice(0, 7);
  if (requested === undefined) return { month: current };
  if (typeof requested !== "string" || !isMonth(requested)) return { month: current, notice: "invalid" };
  if (requested > current) return { month: current, notice: "future" };
  return { month: requested };
}

export function budgetAverageExplanation(analytics: Pick<BudgetAnalytics, "month" | "asOf" | "completedDays" | "completedSpendingDays" | "totalMinor">): string {
  if (analytics.month !== analytics.asOf.slice(0, 7)) return "Среднее за все календарные дни месяца, включая дни без расходов.";
  if (!analytics.completedDays) return "Среднее появится после первого завершённого дня. Сегодняшние расходы в него пока не входят.";
  if (!analytics.completedSpendingDays && analytics.totalMinor > 0) return "В завершённые дни расходов не было. Сегодняшние траты учитываются в бюджете, но ещё не входят в среднее.";
  return "Для среднего учитываются завершённые календарные дни, включая дни без расходов. Траты за сегодня пока не входят.";
}
