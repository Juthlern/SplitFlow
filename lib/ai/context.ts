import { z } from "zod";
import type { BudgetAnalytics } from "@/lib/domain/analytics";

const categoryNames = ["Продукты", "Транспорт", "Жильё", "Здоровье", "Кафе", "Развлечения", "Связь", "Прочее"] as const;
const amount = z.number().int().nonnegative();
export const analyticsContextSchema = z.strictObject({
  version: z.literal(2),
  currency: z.literal("RUB"),
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
  completedDays: z.number().int().min(0).max(31),
  spendingDays: z.number().int().min(0).max(31),
  totalMinor: amount,
  expenseCount: amount,
  averageDailyMinor: amount.nullable(),
  categories: z.array(z.strictObject({ name: z.enum(categoryNames), totalMinor: amount, count: amount })).max(categoryNames.length),
  budget: z.strictObject({
    limitMinor: amount.positive(),
    remainingMinor: z.number().int(),
    status: z.enum(["under", "warning", "reached", "exceeded"]),
    exhaustionDate: z.iso.date().nullable(),
    exhaustionProjected: z.boolean().nullable(),
    warningDate: z.iso.date().nullable(),
    warningProjected: z.boolean().nullable(),
    recommendedDailyMinor: amount.nullable(),
  }).nullable(),
  forecast: z.discriminatedUnion("status", [
    z.strictObject({ status: z.literal("available"), projectedEndMinor: amount, expectedOverspendMinor: amount }),
    z.strictObject({ status: z.enum(["no_budget", "closed", "insufficient", "overflow"]) }),
  ]),
  comparison: z.strictObject({ days: z.number().int().min(1).max(31), currentMinor: amount, previousMinor: amount.positive() }).nullable(),
  patterns: z.array(z.enum(["category_concentration", "spending_up", "spending_down", "budget_risk"])).max(4),
});

export type AnalyticsContext = z.infer<typeof analyticsContextSchema>;

const approved = new Map(categoryNames.map((name) => [name.toLowerCase(), name]));

export function buildAnalyticsContext(analytics: BudgetAnalytics): AnalyticsContext {
  const grouped = new Map<string, AnalyticsContext["categories"][number]>();
  for (const category of analytics.categories) {
    const name = approved.get(category.key.toLowerCase()) ?? "Прочее";
    const bucket = grouped.get(name) ?? { name, totalMinor: 0, count: 0 };
    grouped.set(name, { name, totalMinor: bucket.totalMinor + category.totalMinor, count: bucket.count + category.count });
  }
  const categories = [...grouped.values()].sort((a, b) => b.totalMinor - a.totalMinor);
  const largest = categories.find(({ name }) => name !== "Прочее");
  const { budget, comparison, forecast } = analytics;
  const patterns: AnalyticsContext["patterns"] = [];
  if (largest && BigInt(largest.totalMinor) * 2n >= BigInt(analytics.totalMinor)) patterns.push("category_concentration");
  if (comparison && comparison.currentMinor > comparison.previousMinor) patterns.push("spending_up");
  if (comparison && comparison.currentMinor < comparison.previousMinor) patterns.push("spending_down");
  if ((budget && budget.status !== "under") || (forecast.status === "available" && forecast.expectedOverspendMinor > 0)) {
    patterns.push("budget_risk");
  }

  return analyticsContextSchema.parse({
    version: 2, currency: "RUB", month: analytics.month, totalMinor: analytics.totalMinor,
    completedDays: analytics.completedDays, spendingDays: analytics.completedSpendingDays,
    expenseCount: analytics.expenseCount, averageDailyMinor: analytics.averageDailyMinor, categories,
    budget: budget ? {
      limitMinor: budget.limitMinor, remainingMinor: budget.remainingMinor, status: budget.status,
      exhaustionDate: budget.exhaustion?.date ?? null,
      exhaustionProjected: budget.exhaustion?.projected ?? null,
      warningDate: budget.threshold?.date ?? null,
      warningProjected: budget.threshold?.projected ?? null,
      recommendedDailyMinor: budget.recommendedDailyMinor,
    } : null,
    forecast,
    comparison: comparison ? {
      days: comparison.days, currentMinor: comparison.currentMinor, previousMinor: comparison.previousMinor,
    } : null,
    patterns,
  });
}
