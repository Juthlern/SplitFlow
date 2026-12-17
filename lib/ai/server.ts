import "server-only";

import { z } from "zod";
import { analyticsContextSchema, type AnalyticsContext } from "./context";
import { MockProvider, withRequestLimit, type AIProvider, type AIResult } from "./provider";

type OpenAICompatibleOptions = {
  baseURL: string;
  apiKey: string;
  model: string;
  timeoutMs: number;
};

const completions = z.object({
  choices: z.array(z.object({ message: z.object({ content: z.string().trim().min(1).max(4000) }) })).min(1),
});

export class OpenAICompatibleProvider implements AIProvider {
  private readonly endpoint: URL;

  constructor(private readonly options: OpenAICompatibleOptions, private readonly transport = fetch) {
    const url = new URL(options.baseURL);
    if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash
        || !options.apiKey.trim() || !options.model.trim()
        || !Number.isSafeInteger(options.timeoutMs) || options.timeoutMs < 1 || options.timeoutMs > 30_000) {
      throw new Error("Invalid AI server configuration.");
    }
    url.pathname = `${url.pathname.replace(/\/+$/, "")}/chat/completions`;
    this.endpoint = url;
  }

  async summarize(context: AnalyticsContext): Promise<AIResult> {
    const parsed = analyticsContextSchema.safeParse(context);
    if (!parsed.success) return { status: "invalid_context" };
    const signal = AbortSignal.timeout(this.options.timeoutMs);
    try {
      const response = await this.transport(this.endpoint, {
        method: "POST",
        headers: { Authorization: `Bearer ${this.options.apiKey}`, "Content-Type": "application/json" },
        signal, redirect: "error", cache: "no-store",
        body: JSON.stringify({
          model: this.options.model,
          max_tokens: 500,
          stream: false,
          messages: [
            { role: "system", content: "Кратко опиши бюджет и динамику на основе агрегатов. Не придумывай суммы, проценты или гарантии. Отделяй факт от расчётной оценки." },
            { role: "user", content: JSON.stringify(parsed.data) },
          ],
        }),
      });
      if (response.status === 429) return { status: "rate_limited" };
      if (!response.ok) return { status: "unavailable" };
      const output = completions.safeParse(await response.json());
      return output.success
        ? { status: "ok", source: "remote", text: output.data.choices[0].message.content }
        : { status: "unavailable" };
    } catch {
      return { status: signal.aborted ? "timeout" : "unavailable" };
    }
  }
}

export function configuredAIProvider(env: Readonly<Record<string, string | undefined>> = process.env): AIProvider {
  try {
    let adapter: AIProvider;
    switch (env.AI_PROVIDER ?? "mock") {
      case "mock": adapter = new MockProvider(); break;
      case "openai-compatible":
        adapter = new OpenAICompatibleProvider({
          baseURL: env.AI_BASE_URL ?? "", apiKey: env.AI_API_KEY ?? "", model: env.AI_MODEL ?? "",
          timeoutMs: Number(env.AI_TIMEOUT_MS ?? 5000),
        });
        break;
      default: return { async summarize() { return { status: "unavailable" }; } };
    }
    return withRequestLimit(adapter, Number(env.AI_REQUESTS_PER_MINUTE ?? 5));
  } catch {
    return { async summarize() { return { status: "unavailable" }; } };
  }
}
