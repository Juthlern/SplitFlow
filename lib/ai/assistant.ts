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

export type ReminderValidationFailure =
  | { reason: "response_format" }
  | { reason: "text_length"; stage: "raw" | "template"; length: number }
  | { reason: "placeholder_count"; nameCount: number; amountCount: number }
  | { reason: "invalid_characters" }
  | { reason: "currency_words" };

type ReminderValidation =
  | { ok: true; text: string }
  | { ok: false; diagnostic: ReminderValidationFailure };

export function reminderMessages(tone: ReminderTone) {
  return [
    {
      role: "system",
      content: [
        "Напиши вежливое напоминание о возврате доли общих расходов. Получатель должен вернуть деньги отправителю.",
        "Ответ — один абзац из двух или трёх коротких предложений на русском, от 20 до 320 символов, без JSON, кавычек вокруг ответа, Markdown и комментариев.",
        `Используй ${nameSlot} вместо имени и ${amountSlot} вместо суммы, каждый ровно один раз. Сохрани заглавные латинские буквы и обе пары квадратных скобок в каждом плейсхолдере.`,
        "Сумма будет подставлена целиком вместе с валютой. В остальном тексте используй только кириллицу, пробелы и обычную пунктуацию.",
        "Не добавляй имён, цифр, слов или знаков валюты, эмодзи, сроков, ссылок, контактов или санкций.",
        "Без обращения «уважаемый» или «уважаемая». Спроси, когда получателю будет удобно вернуть деньги.",
        `Пример допустимого ответа для нейтрального тона: ${nameSlot}, добрый день! Когда вам будет удобно вернуть ${amountSlot} за общие расходы?`,
        "Сформулируй ответ в указанном пользователем тоне.",
      ].join(" "),
    },
    { role: "user", content: toneGuidance[tone] },
  ];
}

export function personalizedReminder(raw: string, name: string, amountMinor: number): ReminderValidation {
  if (raw.length > 2000) return { ok: false, diagnostic: { reason: "text_length", stage: "raw", length: raw.length } };
  let template = raw.trim().replace(/^```(?:json|text)?\s*([\s\S]*?)\s*```$/i, "$1");
  if (template.startsWith("{")) {
    try {
      const parsed = reminderTemplate.safeParse(JSON.parse(template));
      if (!parsed.success) return { ok: false, diagnostic: { reason: "response_format" } };
      template = parsed.data.template;
    } catch {
      return { ok: false, diagnostic: { reason: "response_format" } };
    }
  }
  if (template.startsWith("```") || template.endsWith("```")) {
    return { ok: false, diagnostic: { reason: "response_format" } };
  }
  template = template.replace(/[ \t\r\n]+/g, " ").trim();
  if (template.length < 20 || template.length > 320) {
    return { ok: false, diagnostic: { reason: "text_length", stage: "template", length: template.length } };
  }
  const nameCount = template.split(nameSlot).length - 1;
  const amountCount = template.split(amountSlot).length - 1;
  if (nameCount !== 1 || amountCount !== 1) {
    return { ok: false, diagnostic: { reason: "placeholder_count", nameCount, amountCount } };
  }
  const wording = template.replace(nameSlot, "").replace(amountSlot, "");
  if (!/^[\p{Script=Cyrillic} \u00a0.,!?…:;«»()'’\-–—]+$/u.test(wording)
      || !/[\p{Script=Cyrillic}]{3}/u.test(wording)) {
    return { ok: false, diagnostic: { reason: "invalid_characters" } };
  }
  if (/(?:^|[^\p{L}])(?:руб(?:л\p{L}*)?|копе\p{L}*|тысяч\p{L}*|миллион\p{L}*|процент\p{L}*)(?=$|[^\p{L}])/iu.test(wording)) {
    return { ok: false, diagnostic: { reason: "currency_words" } };
  }
  const { recipient, amount } = reminderDetails(name, amountMinor);
  const text = template
    // The provider cannot know the recipient's gender or speak as the debtor.
    .replace(/^уважаем(?:ый|ая) \[\[NAME\]\][!,.]? /iu, "[[NAME]], добрый день! ")
    .replace(/(?<!\p{L})(вернуть) вам(?!\p{L})/giu, "$1")
    .replace(/\[\[(NAME|AMOUNT)\]\]/g, (_, field) => field === "NAME" ? recipient : amount);
  return { ok: true, text };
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
