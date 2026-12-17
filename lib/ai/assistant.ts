import { z } from "zod";
import { money } from "../domain/money";
import type { AnalyticsContext } from "./context";
import { availableInsights, statisticalPlan, type InsightPlan } from "./insights";

export const reminderTone = z.enum(["friendly", "neutral", "business"]);
export type ReminderTone = z.infer<typeof reminderTone>;

const groupId = z.uuid();
export const assistantRequest = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("analyze"), groupId }),
  z.strictObject({ type: z.literal("remind"), groupId, debtorId: z.uuid(), tone: reminderTone }),
]);

export type InsightSource = "statistics" | "mock" | "gigachat" | "openai-compatible" | "ollama";
export type InsightView = {
  source: InsightSource;
  createdAt: string;
  cached: boolean;
  paragraphs: string[];
  recommendations: { title: string; reason: string }[];
  notice?: string;
};

export function insightView(
  context: AnalyticsContext, metadata: Pick<InsightView, "source" | "createdAt" | "cached" | "notice">,
  plan: InsightPlan = statisticalPlan(context),
): InsightView {
  const { advice, sections } = availableInsights(context);
  const order = [plan.focus, ...(["structure", "trend", "budget"] as const).filter((key) => key !== plan.focus)];
  const recommendations = plan.recommendations.map((id) => advice[id]).filter((item) => item !== undefined);
  return { ...metadata, paragraphs: order.flatMap((id) => sections[id]), recommendations };
}

export function reminderText(name: string, amountMinor: number, tone: ReminderTone): string {
  if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) throw new RangeError("Invalid debt amount.");
  const recipient = name.replace(/\s+/g, " ").trim().slice(0, 80) || "участник группы";
  const amount = money(amountMinor);
  switch (tone) {
    case "friendly": return `Привет, ${recipient}! Напоминаю про ${amount} за общие расходы. Когда будет удобно вернуть? Спасибо!`;
    case "neutral": return `${recipient}, добрый день! По общим расходам к возврату ${amount}. Пожалуйста, сообщите, когда сможете рассчитаться.`;
    case "business": return `${recipient}, добрый день. По учёту совместных расходов сумма к возврату составляет ${amount}. Прошу сообщить планируемую дату возврата.`;
  }
}
