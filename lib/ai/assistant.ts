import { z } from "zod";
import { money } from "../domain/money";
import type { AnalyticsContext } from "./context";
import { availableInsights, statisticalPlan, type InsightPlan } from "./insights";

export const reminderTone = z.enum(["friendly", "neutral", "business"]);
export type ReminderTone = z.infer<typeof reminderTone>;
export type ReminderDraft = { text: string; source: "gigachat" | "template" };

const toneGuidance: Record<ReminderTone, string> = {
  friendly: "Дружелюбный и тёплый, на ты.",
  neutral: "Нейтральный и вежливый, на вы.",
  business: "Деловой и сдержанный, на вы.",
};
const reminderTemplate = z.strictObject({ template: z.string() });
const nameSlot = "[[NAME]]";
const amountSlot = "[[AMOUNT]]";

export function reminderMessages(tone: ReminderTone) {
  return [
    { role: "system", content: `Напиши вежливое напоминание о возврате доли совместных расходов. Отправитель ждёт возврата, получатель должен вернуть деньги отправителю. Верни только один короткий абзац на русском, без JSON, оформления и комментариев. Вместо имени напиши ${nameSlot}, вместо суммы напиши ${amountSlot}. Вставь каждый плейсхолдер ровно один раз и сохрани все скобки и буквы без изменений. Обходись без обращения «уважаемый» или «уважаемая». Не добавляй имён, чисел, валюты, сроков, ссылок, контактов или санкций. Спроси получателя, когда ему будет удобно вернуть деньги.` },
    { role: "user", content: toneGuidance[tone] },
  ];
}

export function personalizedReminder(raw: string, name: string, amountMinor: number): string | null {
  if (raw.length > 2000) return null;
  let template = raw.trim().replace(/^```(?:json|text)?\s*([\s\S]*?)\s*```$/i, "$1");
  if (template.startsWith("{")) {
    try {
      const parsed = reminderTemplate.safeParse(JSON.parse(template));
      if (!parsed.success) return null;
      template = parsed.data.template;
    } catch {
      return null;
    }
  }
  template = template.replace(/[ \t\r\n]+/g, " ").trim();
  if (template.length < 20 || template.length > 320) return null;
  if (template.split(nameSlot).length !== 2 || template.split(amountSlot).length !== 2) return null;
  const wording = template.replace(nameSlot, "").replace(amountSlot, "");
  if (!/^[\p{Script=Cyrillic} \u00a0.,!?…:;«»()'’\-–—]+$/u.test(wording)
      || !/[\p{Script=Cyrillic}]{3}/u.test(wording)
      || /(?:^|[^\p{L}])(?:руб(?:л\p{L}*)?|копе\p{L}*|тысяч\p{L}*|миллион\p{L}*|процент\p{L}*)(?=$|[^\p{L}])/iu.test(wording)) {
    return null;
  }
  const { recipient, amount } = reminderDetails(name, amountMinor);
  return template
    // The provider cannot know the recipient's gender or speak as the debtor.
    .replace(/^уважаем(?:ый|ая) \[\[NAME\]\][!,.]? /iu, "[[NAME]], добрый день! ")
    .replace(/(?<!\p{L})(вернуть) вам(?!\p{L})/giu, "$1")
    .replace(/\[\[(NAME|AMOUNT)\]\]/g, (_, field) => field === "NAME" ? recipient : amount);
}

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

function reminderDetails(name: string, amountMinor: number) {
  if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) throw new RangeError("Invalid debt amount.");
  const recipient = name.replace(/\s+/g, " ").trim().slice(0, 80) || "участник группы";
  return { recipient, amount: money(amountMinor) };
}

export function reminderText(name: string, amountMinor: number, tone: ReminderTone): string {
  const { recipient, amount } = reminderDetails(name, amountMinor);
  switch (tone) {
    case "friendly": return `Привет, ${recipient}! Напоминаю про ${amount} за общие расходы. Когда будет удобно вернуть? Спасибо!`;
    case "neutral": return `${recipient}, добрый день! По общим расходам к возврату ${amount}. Пожалуйста, сообщите, когда сможете рассчитаться.`;
    case "business": return `${recipient}, добрый день. По учёту совместных расходов сумма к возврату составляет ${amount}. Прошу сообщить планируемую дату возврата.`;
  }
}
