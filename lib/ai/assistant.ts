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
const wordingResponse = z.union([
  z.strictObject({ wording: z.string() }),
  z.strictObject({ template: z.string() }), // Preserve the previous JSON field for wording-only replies.
]);
const nameSlot = "[[NAME]]";
const amountSlot = "[[AMOUNT]]";
const reminderFrames: Record<ReminderTone, { opening: string; fallback: string }> = {
  friendly: {
    opening: `Привет, ${nameSlot}! Напоминаю про ${amountSlot} за общие расходы.`,
    fallback: "Когда будет удобно вернуть? Спасибо!",
  },
  neutral: {
    opening: `${nameSlot}, добрый день! По общим расходам к возврату ${amountSlot}.`,
    fallback: "Пожалуйста, сообщите, когда сможете рассчитаться.",
  },
  business: {
    opening: `${nameSlot}, добрый день. По учёту совместных расходов сумма к возврату составляет ${amountSlot}.`,
    fallback: "Прошу сообщить планируемую дату возврата.",
  },
};

export type ReminderValidationFailure =
  | { reason: "response_format" }
  | { reason: "text_length"; stage: "raw" | "wording" | "template"; length: number }
  | { reason: "placeholder_count"; nameCount: number; amountCount: number }
  | { reason: "unexpected_placeholders"; nameCount: number; amountCount: number }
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
        "Напиши только вежливую завершающую фразу напоминания о возврате общих расходов. Получатель должен вернуть деньги отправителю.",
        "Приветствие, имя получателя, факт задолженности и сумму приложение добавит самостоятельно.",
        "Спроси, когда получателю будет удобно вернуть долг, в одном или двух коротких предложениях на русском, от 20 до 180 символов.",
        "Используй только кириллицу, пробелы и обычную пунктуацию. Ответ без приветствия, обращения по имени, плейсхолдеров, квадратных скобок, суммы, валюты, цифр, конкретных сроков, ссылок, контактов, санкций, эмодзи, JSON, Markdown, кавычек вокруг ответа и комментариев.",
        "Пример допустимого ответа для нейтрального тона: Подскажите, когда вам будет удобно вернуть долг?",
        "Сформулируй ответ в указанном пользователем тоне.",
      ].join(" "),
    },
    { role: "user", content: toneGuidance[tone] },
  ];
}

function unsafeWording(text: string): ReminderValidationFailure | null {
  if (!/^[\p{Script=Cyrillic} \u00a0.,!?…:;«»()'’\-–—]+$/u.test(text)
      || !/[\p{Script=Cyrillic}]{3}/u.test(text)) {
    return { reason: "invalid_characters" };
  }
  if (/(?:^|[^\p{L}])(?:руб(?:л\p{L}*)?|копе\p{L}*|тысяч\p{L}*|миллион\p{L}*|процент\p{L}*)(?=$|[^\p{L}])/iu.test(text)) {
    return { reason: "currency_words" };
  }
  return null;
}

function stripGeneratedGreeting(text: string) {
  return text.replace(/^(?:привет|здравствуйте|добрый день|доброе утро|добрый вечер)(?:\s*,\s*[^.!?]{1,80})?[!,.]?\s*/iu, "");
}

// Validate the full server-owned template before substituting either local value.
export function personalizeReminderTemplate(template: string, name: string, amountMinor: number): ReminderValidation {
  if (template.length < 20 || template.length > 320) {
    return { ok: false, diagnostic: { reason: "text_length", stage: "template", length: template.length } };
  }
  const nameCount = template.split(nameSlot).length - 1;
  const amountCount = template.split(amountSlot).length - 1;
  if (nameCount !== 1 || amountCount !== 1) {
    return { ok: false, diagnostic: { reason: "placeholder_count", nameCount, amountCount } };
  }
  const diagnostic = unsafeWording(template.replace(nameSlot, "").replace(amountSlot, ""));
  if (diagnostic) return { ok: false, diagnostic };
  const { recipient, amount } = reminderDetails(name, amountMinor);
  const text = template.replace(/\[\[(NAME|AMOUNT)\]\]/g, (_, field) => field === "NAME" ? recipient : amount);
  return { ok: true, text };
}

export function personalizedReminder(raw: string, name: string, amountMinor: number, tone: ReminderTone): ReminderValidation {
  if (raw.length > 2000) return { ok: false, diagnostic: { reason: "text_length", stage: "raw", length: raw.length } };
  let wording = raw.trim().replace(/^```(?:json|text)?\s*([\s\S]*?)\s*```$/i, "$1");
  if (wording.startsWith("{")) {
    try {
      const parsed = wordingResponse.safeParse(JSON.parse(wording));
      if (!parsed.success) return { ok: false, diagnostic: { reason: "response_format" } };
      wording = "wording" in parsed.data ? parsed.data.wording : parsed.data.template;
    } catch {
      return { ok: false, diagnostic: { reason: "response_format" } };
    }
  }
  if (wording.startsWith("```") || wording.endsWith("```")) {
    return { ok: false, diagnostic: { reason: "response_format" } };
  }
  wording = stripGeneratedGreeting(wording.replace(/[ \t\r\n]+/g, " ").trim());
  if (wording.length < 20 || wording.length > 180) {
    return { ok: false, diagnostic: { reason: "text_length", stage: "wording", length: wording.length } };
  }
  const nameCount = wording.split(nameSlot).length - 1;
  const amountCount = wording.split(amountSlot).length - 1;
  if (nameCount || amountCount) {
    return { ok: false, diagnostic: { reason: "unexpected_placeholders", nameCount, amountCount } };
  }
  const diagnostic = unsafeWording(wording);
  if (diagnostic) return { ok: false, diagnostic };
  // Keep the creditor's direction of repayment if the model reverses it.
  const closing = wording.replace(/(?<!\p{L})(вернуть) вам(?!\p{L})/giu, "$1");
  return personalizeReminderTemplate(`${reminderFrames[tone].opening} ${closing}`, name, amountMinor);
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
  sections: { focus: InsightPlan["focus"]; paragraphs: string[] }[];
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
  return { ...metadata, paragraphs: order.flatMap((id) => sections[id]), sections: order.map((focus) => ({ focus, paragraphs: sections[focus] })), recommendations };
}

function reminderDetails(name: string, amountMinor: number) {
  if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) throw new RangeError("Invalid debt amount.");
  const recipient = name.replace(/\s+/g, " ").trim().slice(0, 80) || "участник группы";
  return { recipient, amount: money(amountMinor) };
}

export function reminderText(name: string, amountMinor: number, tone: ReminderTone): string {
  const { opening, fallback } = reminderFrames[tone];
  const result = personalizeReminderTemplate(`${opening} ${fallback}`, name, amountMinor);
  if (!result.ok) throw new Error("Invalid local reminder template.");
  return result.text;
}
