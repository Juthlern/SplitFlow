import "server-only";

import { createHash } from "node:crypto";
import { z } from "zod";
import { createAiRuntimeClient, type createClient } from "../supabase/server";
import type { GroupLedger } from "../supabase/ledger";
import { analyzeLedger } from "../supabase/budget-analytics";
import { reportingCalendar } from "../reporting-calendar";
import {
  insightView, personalizedReminder, reminderText,
  type InsightSource, type InsightView, type ReminderDraft, type ReminderTone, type ReminderValidationFailure,
} from "./assistant";
import { buildAnalyticsContext, type AnalyticsContext } from "./context";
import { checkedPlan } from "./insights";
import type { AIFailureStatus, AIProvider, AIResponseIssue } from "./provider";
import { configuredAIProvider } from "./server";

type Reading = { groupId: string; context: AnalyticsContext; fingerprint: string };
const cacheEntry = z.object({
  result: z.object({
    plan: z.unknown(),
    usage: z.object({
      promptTokens: z.number().int().nonnegative().optional(),
      completionTokens: z.number().int().nonnegative().optional(),
      totalTokens: z.number().int().nonnegative().optional(),
    }).optional(),
  }),
  createdAt: z.iso.datetime({ offset: true }),
});
const reservationSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("cached"), entry: cacheEntry }),
  z.object({ status: z.literal("reserved"), leaseId: z.uuid() }),
  z.object({ status: z.enum(["quota", "busy"]) }),
]);

let provider: AIProvider | undefined;

export function insightMode(groupId: string): InsightSource {
  const mode = process.env.AI_PROVIDER ?? "gigachat";
  if (mode === "mock") return "mock";
  const allowAllGroups = process.env.AI_ALLOW_ALL_GROUPS === "true";
  const allowedGroups = (process.env.AI_ALLOWED_GROUP_IDS ?? "").split(",").map((id) => id.trim());
  if ((!allowAllGroups && !allowedGroups.includes(groupId))
      || !/^[0-9a-f]{64}$/.test(process.env.AI_RUNTIME_KEY ?? "")) return "statistics";
  return mode === "gigachat" || mode === "openai-compatible" || mode === "ollama" ? mode : "statistics";
}

export async function readInsightInputs(
  supabase: Awaited<ReturnType<typeof createClient>>, groupId: string, ledger: GroupLedger,
): Promise<Reading> {
  const { today } = reportingCalendar();
  const month = today.slice(0, 7);
  const { data: budget, error } = await supabase.from("budgets").select("limit_minor")
    .eq("group_id", groupId).eq("month", `${month}-01`).maybeSingle();
  if (error) throw new Error("Cannot read insight budget.");
  const context = buildAnalyticsContext(analyzeLedger(ledger, month, today, budget?.limit_minor ?? null));
  // Scope and revision inputs remain on the server. Only context goes to the provider.
  const fingerprint = createHash("sha256").update(JSON.stringify([
    "splitflow-insights-plan-v1", insightMode(groupId), process.env.GIGACHAT_MODEL ?? "GigaChat-2",
    process.env.AI_MODEL, process.env.AI_BASE_URL, process.env.GIGACHAT_BASE_URL, today, context,
    ledger.expenses.map(({ id, revision }) => [id, revision]),
    ledger.settlements.map(({ id }) => id), ledger.members.map(({ id }) => id),
  ])).digest("hex");
  return { groupId, context, fingerprint };
}

function local(reading: Reading, notice?: string) {
  return insightView(reading.context, { source: "statistics", createdAt: new Date().toISOString(), cached: false, notice });
}

function fromCache(reading: Reading, source: InsightSource, data: unknown): InsightView | null {
  const entry = cacheEntry.safeParse(data);
  if (!entry.success) return null;
  const plan = checkedPlan(JSON.stringify(entry.data.result.plan ?? null), reading.context);
  return plan ? insightView(reading.context, { source, createdAt: entry.data.createdAt, cached: true }, plan) : null;
}

export async function initialInsight(reading: Reading): Promise<InsightView> {
  const source = insightMode(reading.groupId);
  if (source !== "statistics" && source !== "mock" && reading.context.expenseCount > 0) {
    const client = await createAiRuntimeClient();
    const response = await client?.rpc("ai_read", { p_group_id: reading.groupId, p_fingerprint: reading.fingerprint });
    const cached = response && !response.error ? fromCache(reading, source, response.data) : null;
    if (cached) return cached;
  }
  return local(reading, source === "statistics"
    ? "Для этой группы доступен автоматический анализ."
    : undefined);
}

async function reserveAi(groupId: string, fingerprint: string, source: InsightSource) {
  const client = await createAiRuntimeClient();
  if (!client) return null;
  const { data, error } = await client.rpc("ai_reserve", {
    p_group_id: groupId, p_fingerprint: fingerprint,
    p_app_limit: Number(process.env.AI_APP_DAILY_LIMIT ?? 40),
    p_user_limit: Number(process.env.AI_USER_DAILY_LIMIT ?? 5),
    p_parallel: source === "gigachat" && (process.env.GIGACHAT_SCOPE ?? "GIGACHAT_API_PERS") === "GIGACHAT_API_PERS"
      ? 1 : Number(process.env.AI_MAX_PARALLEL ?? 1),
  });
  const parsed = reservationSchema.safeParse(data);
  return error || !parsed.success ? null : { client, reservation: parsed.data };
}

type ReminderDiagnostic = ReminderValidationFailure
  | { reason: "provider_error"; status: AIFailureStatus; responseIssue?: AIResponseIssue }
  | { reason: "quota_blocked"; status: "quota" | "busy" | "cached" }
  | { reason: "mode_not_enabled" | "provider_not_configured" | "provider_non_remote"
      | "provider_exception" | "quota_reserve_error" | "quota_release_error" };

export async function generateReminder(
  groupId: string, tone: ReminderTone, name: string, amountMinor: number,
): Promise<ReminderDraft> {
  const template: ReminderDraft = { text: reminderText(name, amountMinor, tone), source: "template" };
  const fallback = (diagnostic: ReminderDiagnostic) => {
    // Closed diagnostic codes and validation counters only. Never log model text,
    // exceptions, group/user/lease IDs, headers or personalized data.
    console.warn(JSON.stringify({ event: "splitflow.ai.reminder.fallback", ...diagnostic }));
    return template;
  };
  if (insightMode(groupId) !== "gigachat") return fallback({ reason: "mode_not_enabled" });
  const adapter = provider ??= configuredAIProvider();
  if (!adapter.draftReminder) return fallback({ reason: "provider_not_configured" });

  // Share quotas and concurrency with analyses, without persisting reminders in their cache.
  const fingerprint = createHash("sha256").update(`splitflow-reminder-v2:${tone}`).digest("hex");
  const slot = await reserveAi(groupId, fingerprint, "gigachat").catch(() => null);
  if (!slot) return fallback({ reason: "quota_reserve_error" });
  if (slot.reservation.status !== "reserved") {
    return fallback({ reason: "quota_blocked", status: slot.reservation.status });
  }

  let outcome: { ok: true; text: string } | { ok: false; diagnostic: ReminderDiagnostic };
  try {
    const result = await adapter.draftReminder(tone);
    if (result.status !== "ok") {
      outcome = { ok: false, diagnostic: {
        reason: "provider_error", status: result.status, responseIssue: result.responseIssue,
      } };
    } else if (result.source !== "remote") {
      outcome = { ok: false, diagnostic: { reason: "provider_non_remote" } };
    } else {
      outcome = personalizedReminder(result.text, name, amountMinor, tone);
    }
  } catch {
    outcome = { ok: false, diagnostic: { reason: "provider_exception" } };
  }

  try {
    const finished = await slot.client.rpc("ai_finish", {
      p_group_id: groupId, p_lease_id: slot.reservation.leaseId, p_result: null,
    });
    if (finished.error || finished.data !== true) return fallback({ reason: "quota_release_error" });
  } catch {
    return fallback({ reason: "quota_release_error" });
  }
  return outcome.ok ? { text: outcome.text, source: "gigachat" } : fallback(outcome.diagnostic);
}

export async function refreshInsight(reading: Reading): Promise<InsightView> {
  const source = insightMode(reading.groupId);
  if (reading.context.expenseCount === 0) return local(reading, "Добавьте расходы, чтобы получить рекомендации по данным группы.");
  if (source === "statistics") return local(reading, "Для этой группы доступен автоматический анализ.");
  if (source === "mock") {
    const result = await (provider ??= configuredAIProvider()).summarize(reading.context);
    const plan = result.status === "ok" ? checkedPlan(result.text, reading.context) : null;
    return plan ? insightView(reading.context, { source, createdAt: new Date().toISOString(), cached: false }, plan) : local(reading);
  }
  const slot = await reserveAi(reading.groupId, reading.fingerprint, source);
  if (!slot) return local(reading, "Хранилище квот недоступно.");
  const { client, reservation } = slot;
  if (reservation.status === "cached") {
    return fromCache(reading, source, reservation.entry) ?? local(reading, "Сохранённый ответ недоступен.");
  }
  if (reservation.status === "quota") return local(reading, "Суточная квота AI исчерпана.");
  if (reservation.status !== "reserved") return local(reading, "Сейчас формируется другой анализ. Повторите чуть позже.");

  const result = await (provider ??= configuredAIProvider()).summarize(reading.context)
    .catch(() => ({ status: "unavailable" } as const));
  const plan = result.status === "ok" ? checkedPlan(result.text, reading.context) : null;
  const usage = result.status === "ok" ? result.usage : undefined;
  const finished = await client.rpc("ai_finish", {
    p_group_id: reading.groupId, p_lease_id: reservation.leaseId,
    p_result: plan ? { plan, ...(usage ? { usage } : {}) } : null,
  });
  if (finished.error || finished.data !== true) return local(reading, "Не удалось сохранить ответ AI.");
  if (!plan) return local(reading, result.status === "rate_limited"
    ? "Провайдер ограничил частоту запросов. Повторите позже."
    : "Провайдер сейчас недоступен или вернул неподходящий ответ.");
  return insightView(reading.context, { source, createdAt: new Date().toISOString(), cached: false }, plan);
}
