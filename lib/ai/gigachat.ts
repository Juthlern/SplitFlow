import "server-only";

import { randomUUID } from "node:crypto";
import { z } from "zod";
import { analyticsContextSchema, type AnalyticsContext } from "./context";
import { reminderMessages, reminderTone, type ReminderTone } from "./assistant";
import { insightMessages } from "./insights";
import type { AIProvider, AIResult } from "./provider";
import { boundedJson, completionURL, endpointURL, failedStatus, requestChatCompletion, type ChatMessage } from "./transport";

export const personalOAuthURL = "https://ngw.devices.sberbank.ru:9443/api/v2/oauth";
export const gigaBaseURL = "https://api.giga.chat/v1";
const refreshSkewMs = 60_000;

type Settings = {
  oauthURL: string; baseURL: string; scope: string; authorizationKey: string; model: string; timeoutMs: number;
};
type Access = { status: "token"; value: string; expiresAt: number };
type AccessResult = Access | { status: "unavailable" | "timeout" | "rate_limited" | "unauthorized" };
const oauthResponse = z.object({ access_token: z.string().min(1).max(5000), expires_at: z.number().int().positive() });

export class GigaChatProvider implements AIProvider {
  private readonly oauth: URL;
  private readonly endpoint: URL;
  private access?: Access;
  private pending?: Promise<AccessResult>;

  constructor(private readonly settings: Settings, private readonly transport = fetch, private readonly clock = Date.now) {
    this.oauth = endpointURL(settings.oauthURL);
    this.endpoint = completionURL(settings.baseURL);
    if (!settings.authorizationKey.trim() || !settings.model.trim()
      || !/^GIGACHAT_API_(PERS|B2B|CORP)$/.test(settings.scope)
      || !Number.isSafeInteger(settings.timeoutMs) || settings.timeoutMs < 1 || settings.timeoutMs > 30_000) {
      throw new Error("Invalid GigaChat server configuration.");
    }
  }

  private async requestToken(): Promise<AccessResult> {
    const signal = AbortSignal.timeout(this.settings.timeoutMs);
    try {
      const response = await this.transport(this.oauth, {
        method: "POST", redirect: "error", cache: "no-store", signal,
        headers: {
          Authorization: `Basic ${this.settings.authorizationKey.trim()}`,
          "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json", RqUID: randomUUID(),
        },
        body: new URLSearchParams({ scope: this.settings.scope }),
      });
      if (!response.ok) return { status: failedStatus(response.status) };
      const parsed = oauthResponse.safeParse(await boundedJson(response, 8192));
      if (!parsed.success || parsed.data.expires_at <= this.clock()) return { status: "unavailable" };
      this.access = { status: "token", value: parsed.data.access_token, expiresAt: parsed.data.expires_at };
      return this.access;
    } catch {
      return { status: signal.aborted ? "timeout" : "unavailable" };
    }
  }

  private async getToken(): Promise<AccessResult> {
    if (this.access && this.access.expiresAt - this.clock() > refreshSkewMs) return this.access;
    const pending = this.pending ??= this.requestToken();
    try {
      return await pending;
    } finally {
      if (this.pending === pending) this.pending = undefined;
    }
  }

  async summarize(context: AnalyticsContext): Promise<AIResult> {
    const parsed = analyticsContextSchema.safeParse(context);
    if (!parsed.success) return { status: "invalid_context" };
    return this.complete(insightMessages(parsed.data));
  }

  async draftReminder(tone: ReminderTone): Promise<AIResult> {
    const parsed = reminderTone.safeParse(tone);
    if (!parsed.success) return { status: "invalid_context" };
    return this.complete(reminderMessages(parsed.data), 180, true);
  }

  private async complete(messages: ChatMessage[], maxTokens?: number, diagnoseResponse = false): Promise<AIResult> {
    const access = await this.getToken();
    if (access.status !== "token") return access;
    const result = await requestChatCompletion(
      this.endpoint, access.value, this.settings.model, this.settings.timeoutMs, messages, this.transport, maxTokens, diagnoseResponse,
    );
    if (result.status === "unauthorized" && this.access === access) this.access = undefined;
    return result;
  }
}
