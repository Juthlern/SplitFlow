import "server-only";

import { z } from "zod";
import { analyticsContextSchema, type AnalyticsContext } from "./context";
import { insightMessages } from "./insights";
import type { AIResponseIssue, AIResult } from "./provider";

const tokens = z.number().int().nonnegative();
const completions = z.object({
  choices: z.array(z.object({
    message: z.object({ content: z.string().trim().min(1).max(2000) }),
    finish_reason: z.string().optional(),
  })).min(1),
  usage: z.object({
    prompt_tokens: tokens.optional(), completion_tokens: tokens.optional(), total_tokens: tokens.optional(),
  }).optional(),
});

export function failedStatus(status: number) {
  if (status === 401 || status === 403) return "unauthorized" as const;
  return status === 429 ? "rate_limited" as const : "unavailable" as const;
}

class BoundedJsonError extends Error {
  constructor(readonly issue: "response_format" | "response_length") {
    super("Invalid bounded JSON response.");
  }
}

export async function boundedJson(response: Pick<Response, "body">, maxBytes: number): Promise<unknown> {
  const reader = response.body?.getReader();
  if (!reader) throw new BoundedJsonError("response_format");
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let bytes = 0;
  let body = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > maxBytes) {
        await reader.cancel().catch(() => undefined);
        throw new BoundedJsonError("response_length");
      }
      try {
        body += decoder.decode(value, { stream: true });
      } catch {
        throw new BoundedJsonError("response_format");
      }
    }
    try {
      return JSON.parse(body + decoder.decode());
    } catch {
      throw new BoundedJsonError("response_format");
    }
  } finally {
    reader.releaseLock();
  }
}

export type ChatMessage = { role: string; content: string };

export async function requestChatCompletion(
  endpoint: URL, apiKey: string, model: string, timeoutMs: number,
  messages: ChatMessage[], transport: typeof fetch, maxTokens = 300,
  diagnoseResponse = false,
): Promise<AIResult> {
  const invalidResponse = (responseIssue: AIResponseIssue): AIResult =>
    diagnoseResponse ? { status: "unavailable", responseIssue } : { status: "unavailable" };
  const body = JSON.stringify({ model, max_tokens: maxTokens, stream: false, messages });
  if (new TextEncoder().encode(body).byteLength > 8192) return { status: "invalid_context" };
  const signal = AbortSignal.timeout(timeoutMs);
  try {
    const response = await transport(endpoint, {
      method: "POST",
      headers: {
        Accept: "application/json", "Content-Type": "application/json",
        ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
      },
      signal, redirect: "error", cache: "no-store", body,
    });
    if (!response.ok) return { status: failedStatus(response.status) };
    const output = completions.safeParse(await boundedJson(response, 16_384));
    if (!output.success) {
      const contentLengthIssue = output.error.issues.some((issue) =>
        (issue.code === "too_big" || issue.code === "too_small") && issue.path.at(-1) === "content");
      return invalidResponse(contentLengthIssue ? "response_length" : "response_format");
    }
    const choice = output.data.choices[0];
    if (choice.finish_reason && choice.finish_reason !== "stop") {
      return invalidResponse(choice.finish_reason === "length" ? "response_length" : "response_incomplete");
    }
    const usage = output.data.usage;
    return {
      status: "ok", source: "remote", text: choice.message.content,
      ...(usage ? { usage: { promptTokens: usage.prompt_tokens, completionTokens: usage.completion_tokens, totalTokens: usage.total_tokens } } : {}),
    };
  } catch (error) {
    if (signal.aborted) return { status: "timeout" };
    if (error instanceof BoundedJsonError) return invalidResponse(error.issue);
    return { status: "unavailable" };
  }
}

export async function requestCompletion(
  endpoint: URL, apiKey: string, model: string, timeoutMs: number,
  context: AnalyticsContext, transport: typeof fetch,
): Promise<AIResult> {
  const parsed = analyticsContextSchema.safeParse(context);
  if (!parsed.success) return { status: "invalid_context" };
  return requestChatCompletion(endpoint, apiKey, model, timeoutMs, insightMessages(parsed.data), transport);
}

export function endpointURL(value: string, loopbackAllowed = false): URL {
  const url = new URL(value);
  const loopback = url.protocol === "http:" && ["127.0.0.1", "[::1]", "localhost"].includes(url.hostname);
  if ((url.protocol !== "https:" && !(loopbackAllowed && loopback))
      || (loopbackAllowed && !["127.0.0.1", "[::1]", "localhost"].includes(url.hostname))
      || url.username || url.password || url.search || url.hash) {
    throw new Error("Invalid AI server URL.");
  }
  return url;
}

export function completionURL(base: string, loopbackAllowed = false) {
  const url = endpointURL(base, loopbackAllowed);
  url.pathname = `${url.pathname.replace(/\/+$/, "")}/chat/completions`;
  return url;
}
