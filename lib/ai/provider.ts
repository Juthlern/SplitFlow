import { analyticsContextSchema, type AnalyticsContext } from "./context";
import { statisticalPlan } from "./insights";

export type AIUsage = { promptTokens?: number; completionTokens?: number; totalTokens?: number };
export type AIResult =
  | { status: "ok"; source: "mock" | "remote"; text: string; usage?: AIUsage }
  | { status: "unavailable" | "timeout" | "rate_limited" | "invalid_context" | "unauthorized" };

export interface AIProvider {
  summarize(context: AnalyticsContext): Promise<AIResult>;
}

export class MockProvider implements AIProvider {
  async summarize(context: AnalyticsContext): Promise<AIResult> {
    const parsed = analyticsContextSchema.safeParse(context);
    if (!parsed.success) return { status: "invalid_context" };
    return { status: "ok", source: "mock", text: JSON.stringify(statisticalPlan(parsed.data)) };
  }
}

export function withRequestLimit(provider: AIProvider, perMinute: number, clock = Date.now): AIProvider {
  if (!Number.isSafeInteger(perMinute) || perMinute <= 0) throw new RangeError("Invalid request limit.");
  let started = clock();
  let attempts = 0;
  return {
    async summarize(context) {
      const validated = analyticsContextSchema.safeParse(context);
      if (!validated.success) return { status: "invalid_context" };
      const now = clock();
      if (now - started >= 60_000 || now < started) {
        started = now;
        attempts = 0;
      }
      if (attempts >= perMinute) return { status: "rate_limited" };
      attempts++;
      try {
        return await provider.summarize(validated.data);
      } catch {
        return { status: "unavailable" };
      }
    },
  };
}
