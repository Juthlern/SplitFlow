import { z } from "zod";
import { money } from "../domain/money";
import type { AnalyticsContext } from "./context";

const focus = z.enum(["structure", "trend", "budget"]);
const recommendation = z.enum(["review_category", "plan_purchases", "slow_down", "set_limit", "track_more", "maintain_pace"]);
export const planSchema = z.strictObject({
  focus,
  recommendations: z.array(recommendation).min(1).max(3).refine((ids) => new Set(ids).size === ids.length),
});
export type InsightPlan = z.infer<typeof planSchema>;

const dayFormat = new Intl.DateTimeFormat("ru-RU", { day: "numeric", month: "long", timeZone: "UTC" });
const displayDay = (day: string) => dayFormat.format(new Date(`${day}T00:00:00Z`));

export function availableInsights(context: AnalyticsContext) {
  const top = context.categories[0];
  const known = context.categories.find((category) => category.name !== "Прочее");
  const { comparison, budget, forecast } = context;
  const sections: Record<InsightPlan["focus"], string[]> = {
    structure: [`Записано расходов: ${context.expenseCount}. Потрачено ${money(context.totalMinor)}.`],
    trend: [],
    budget: [],
  };
  if (top) sections.structure.push(`Крупнейшая категория — «${top.name}» (${money(top.totalMinor)}).`);
  if (context.patterns.includes("category_concentration") && known) {
    sections.structure.push(`На «${known.name}» приходится как минимум половина расходов периода.`);
  }
  if (comparison) {
    const first = `За первые ${comparison.days} дней потрачено ${money(comparison.currentMinor)}`;
    const prior = `за такой же период прошлого месяца — ${money(comparison.previousMinor)}`;
    sections.trend.push(`${first}, ${prior}.`);
  } else sections.trend.push("Для сравнения с прошлым месяцем пока мало данных за сопоставимые дни.");
  if (context.averageDailyMinor !== null) sections.trend.push(`Средний расход за завершённый день — ${money(context.averageDailyMinor)}.`);
  if (budget) {
    sections.budget.push(budget.remainingMinor < 0
      ? `Лимит превышен на ${money(-budget.remainingMinor)}.`
      : budget.remainingMinor === 0 ? "Лимит исчерпан." : `До лимита остаётся ${money(budget.remainingMinor)}.`);
    if (budget.warningDate) sections.budget.push(`Порог 80% — ${displayDay(budget.warningDate)} (${budget.warningProjected ? "оценка" : "факт"}).`);
    if (budget.exhaustionDate) sections.budget.push(`Исчерпание лимита — ${displayDay(budget.exhaustionDate)} (${budget.exhaustionProjected ? "оценка" : "факт"}).`);
    if (budget.recommendedDailyMinor !== null) sections.budget.push(`Рекомендуемый лимит на день — ${money(budget.recommendedDailyMinor)}.`);
  } else sections.budget.push("Бюджет на этот месяц пока не установлен.");
  if (forecast.status === "available") {
    sections.budget.push(`При текущем темпе ожидаются расходы ${money(forecast.projectedEndMinor)} к концу месяца${forecast.expectedOverspendMinor ? `, прогнозируемый перерасход — ${money(forecast.expectedOverspendMinor)}` : ""}.`);
  } else if (forecast.status === "insufficient") {
    sections.budget.push("Прогноз появится после трёх завершённых дней с расходами хотя бы в два из них.");
  } else if (forecast.status === "overflow") {
    sections.budget.push("Оценка превышает поддерживаемый диапазон сумм.");
  }

  const advice: Partial<Record<InsightPlan["recommendations"][number], { title: string; reason: string }>> = {};
  if (context.patterns.includes("budget_risk")) advice.slow_down = {
    title: "Сверьте ближайшие покупки с дневным лимитом",
    reason: budget?.recommendedDailyMinor === 0
      ? "Фактические расходы исчерпали бюджет. Отложите необязательные покупки или пересмотрите лимит вместе с группой."
      : "Фактические расходы приблизились к лимиту или расчёт показывает риск перерасхода. Запланируйте обязательные траты отдельно.",
  };
  if (known) advice.review_category = {
    title: `Проверьте покупки в категории «${known.name}»`,
    reason: `Это крупнейшая из распознанных категорий: ${money(known.totalMinor)}. Сравните цены повторяющихся покупок и проверьте, где есть более дешёвая замена.`,
  };
  if (comparison && comparison.currentMinor > comparison.previousMinor) advice.plan_purchases = {
    title: "Запланируйте покупки заранее",
    reason: "За сопоставимые дни расходы выросли. Составьте список необходимого и отдельно согласуйте незапланированные покупки.",
  };
  if (!budget && context.expenseCount > 0) advice.set_limit = {
    title: "Согласуйте месячный лимит",
    reason: "Пока нет суммы, с которой можно сравнить траты группы. Используйте прошлые расходы как ориентир.",
  };
  if (forecast.status === "insufficient" || context.expenseCount === 0) advice.track_more = {
    title: "Вносите расходы в день покупки",
    reason: "Регулярные записи помогут оценивать темп трат по завершённым дням и сравнивать периоды.",
  };
  if (budget?.status === "under" && forecast.status === "available" && forecast.expectedOverspendMinor === 0) {
    advice.maintain_pace = {
      title: "Сверяйте темп расходов с бюджетом раз в неделю",
      reason: "При наблюдаемом темпе прогноз укладывается в лимит. Новая крупная покупка может изменить прогноз.",
    };
  }
  if (!Object.keys(advice).length) advice.track_more = {
    title: "Отмечайте повторяющиеся покупки",
    reason: "Разделение регулярных и разовых трат поможет понять изменения в следующем периоде.",
  };
  return { sections, advice };
}

export function statisticalPlan(context: AnalyticsContext): InsightPlan {
  return {
    focus: context.patterns.includes("budget_risk") ? "budget" : context.comparison ? "trend" : "structure",
    recommendations: recommendation.array().parse(Object.keys(availableInsights(context).advice)).slice(0, 3),
  };
}

export function checkedPlan(raw: string, context: AnalyticsContext): InsightPlan | null {
  if (raw.length > 2000) return null;
  try {
    const cleaned = raw.trim().replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/i, "$1");
    const parsed = planSchema.safeParse(JSON.parse(cleaned));
    if (!parsed.success) return null;
    const { advice } = availableInsights(context);
    return parsed.data.recommendations.every((id) => Object.hasOwn(advice, id)) ? parsed.data : null;
  } catch {
    return null;
  }
}

export function insightMessages(context: AnalyticsContext) {
  const { advice } = availableInsights(context);
  return [
    { role: "system", content: "Выбери акцент и от 1 до 3 подходящих рекомендаций для бюджета общей группы. Верни только JSON с focus (structure, trend или budget) и recommendations (массив идентификаторов из allowed). Не добавляй текст, суммы, проценты или поля. Денежные данные уже рассчитаны, суммы в копейках." },
    { role: "user", content: JSON.stringify({ analytics: context, allowed: Object.entries(advice).map(([id, value]) => [id, value.title]) }) },
  ];
}
