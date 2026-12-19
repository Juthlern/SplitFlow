import "server-only";

import type { AnalyticsContext } from "./context";
import { GigaChatProvider, gigaBaseURL, personalOAuthURL } from "./gigachat";
import { gigaChatTransport } from "./gigachat-tls";
import { MockProvider, withRequestLimit, type AIProvider, type AIResult } from "./provider";
import { completionURL, requestCompletion } from "./transport";

type OpenAICompatibleOptions = {
  baseURL: string;
  apiKey: string;
  model: string;
  timeoutMs: number;
  local?: boolean;
};

export class OpenAICompatibleProvider implements AIProvider {
  private readonly endpoint: URL;

  constructor(private readonly options: OpenAICompatibleOptions, private readonly transport = fetch) {
    this.endpoint = completionURL(options.baseURL, options.local);
    if ((!options.local && !options.apiKey.trim()) || !options.model.trim()
        || !Number.isSafeInteger(options.timeoutMs) || options.timeoutMs < 1 || options.timeoutMs > 30_000) {
      throw new Error("Invalid AI server configuration.");
    }
  }

  summarize(context: AnalyticsContext): Promise<AIResult> {
    return requestCompletion(this.endpoint, this.options.apiKey, this.options.model, this.options.timeoutMs, context, this.transport);
  }
}

export function configuredAIProvider(env: Readonly<Record<string, string | undefined>> = process.env): AIProvider {
  const unavailable: AIProvider = { async summarize() { return { status: "unavailable" }; } };
  try {
    let adapter: AIProvider;
    const timeoutMs = Number(env.AI_TIMEOUT_MS ?? 12_000);
    switch (env.AI_PROVIDER ?? "gigachat") {
      case "mock": return new MockProvider();
      case "gigachat":
        adapter = new GigaChatProvider({
          oauthURL: env.GIGACHAT_OAUTH_URL ?? personalOAuthURL,
          baseURL: env.GIGACHAT_BASE_URL ?? gigaBaseURL,
          model: env.GIGACHAT_MODEL ?? "GigaChat-2",
          authorizationKey: env.GIGACHAT_AUTHORIZATION_KEY ?? "",
          scope: env.GIGACHAT_SCOPE ?? "GIGACHAT_API_PERS", timeoutMs,
        }, gigaChatTransport(env.GIGACHAT_CA_PEM));
        break;
      case "openai-compatible":
      case "ollama":
        adapter = new OpenAICompatibleProvider({
          baseURL: env.AI_BASE_URL || (env.AI_PROVIDER === "ollama" ? "http://127.0.0.1:11434/v1" : ""),
          apiKey: env.AI_API_KEY ?? "", model: env.AI_MODEL ?? "", timeoutMs, local: env.AI_PROVIDER === "ollama",
        });
        break;
      default: return unavailable;
    }
    return withRequestLimit(adapter, Number(env.AI_REQUESTS_PER_MINUTE ?? 5));
  } catch {
    return unavailable;
  }
}
