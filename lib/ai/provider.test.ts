import { describe, expect, it, vi } from "vitest";
import { analyzeMonth } from "../domain/analytics";
import { analyticsContextSchema, buildAnalyticsContext } from "./context";
import { MockProvider, withRequestLimit } from "./provider";
import { OpenAICompatibleProvider, configuredAIProvider } from "./server";

vi.mock("server-only", () => ({}));

const privateText = "Оплата Ивану, ivan@example.org, invite-secret";
const report = analyzeMonth([
  { kind: "expense", payerId: "private-user-uuid", date: "2026-04-01", amountMinor: 1500, category: "Кафе" },
  { kind: "expense", payerId: "private-user-2", date: "2026-04-02", amountMinor: 900, category: privateText },
], "2026-04", "2026-04-04", 9000);
const context = buildAnalyticsContext(report);
const config = { baseURL: "https://provider.invalid/v1/", apiKey: "test-key", model: "test-model", timeoutMs: 2000 };

describe("analytics provider boundary", () => {
  it("only sends fixed category names and validated aggregates, with free text grouped into Other", () => {
    expect(context.categories).toEqual([
      { name: "Кафе", totalMinor: 1500, count: 1 }, { name: "Прочее", totalMinor: 900, count: 1 },
    ]);
    expect(context.patterns).toContain("category_concentration");
    const serialized = JSON.stringify(context);
    for (const fragment of ["private-user", "example.org", "Иван", "invite", "participants"]) {
      expect(serialized).not.toContain(fragment);
    }
    expect(analyticsContextSchema.safeParse({ ...context, email: "someone@example.org" }).success).toBe(false);
    expect(analyticsContextSchema.safeParse({
      ...context, categories: [{ name: privateText, totalMinor: 900, count: 1 }],
    }).success).toBe(false);
  });

  it("returns marked local results and limits requests without using the network", async () => {
    let time = 0;
    const provider = withRequestLimit(new MockProvider(), 1, () => time);
    expect(await provider.summarize(context)).toMatchObject({ status: "ok", source: "mock" });
    expect(await provider.summarize(context)).toEqual({ status: "rate_limited" });
    time = 60_000;
    expect(await provider.summarize(context)).toMatchObject({ status: "ok", source: "mock" });
    expect(await configuredAIProvider({ AI_PROVIDER: "openai-compatible" }).summarize(context))
      .toEqual({ status: "unavailable" });
  });

  it("uses the chosen base URL, key, model and the safe payload with a mocked transport", async () => {
    const transport = vi.fn<typeof fetch>(async () => Response.json({ choices: [{ message: { content: "Тест" } }] }));
    const provider = new OpenAICompatibleProvider(config, transport);
    expect(await provider.summarize(context)).toEqual({ status: "ok", source: "remote", text: "Тест" });
    const [url, options] = transport.mock.calls[0];
    expect(String(url)).toBe("https://provider.invalid/v1/chat/completions");
    expect(new Headers(options?.headers).get("Authorization")).toBe("Bearer test-key");
    expect(options?.redirect).toBe("error");
    const body = JSON.parse(String(options?.body));
    expect(body.model).toBe("test-model");
    expect(JSON.parse(body.messages[1].content).analytics).toEqual(context);
    expect(transport).toHaveBeenCalledTimes(1);
  });

  it("handles quota, malformed responses, HTTP and transport errors", async () => {
    for (const status of [429, 503]) {
      const provider = new OpenAICompatibleProvider(config, async () => new Response(null, { status }));
      expect(await provider.summarize(context)).toEqual({ status: status === 429 ? "rate_limited" : "unavailable" });
    }
    const malformed = new OpenAICompatibleProvider(config, async () => Response.json({ choices: [] }));
    expect(await malformed.summarize(context)).toEqual({ status: "unavailable" });
    const offline = new OpenAICompatibleProvider(config, async () => { throw new Error("Offline"); });
    expect(await offline.summarize(context)).toEqual({ status: "unavailable" });
  });

  it("aborts stalled provider calls at the configured deadline", async () => {
    const stalled = new OpenAICompatibleProvider({ ...config, timeoutMs: 25 }, async (_url, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(init.signal?.reason), { once: true });
      }),
    );
    expect(await stalled.summarize(context)).toEqual({ status: "timeout" });
  });

  it("allows Ollama through the dedicated loopback mode without allowing generic HTTP", async () => {
    const transport = vi.fn<typeof fetch>(async () => Response.json({ choices: [{ message: { content: "Тест" } }] }));
    const local = new OpenAICompatibleProvider({
      ...config, baseURL: "http://127.0.0.1:11434/v1", apiKey: "", local: true,
    }, transport);
    expect((await local.summarize(context)).status).toBe("ok");
    const [url, options] = transport.mock.calls[0];
    expect(String(url)).toBe("http://127.0.0.1:11434/v1/chat/completions");
    expect(new Headers(options?.headers).get("Authorization")).toBeNull();
    expect(() => new OpenAICompatibleProvider({ ...config, baseURL: "http://provider.invalid", local: true })).toThrow();
    expect(() => new OpenAICompatibleProvider({ ...config, baseURL: "http://127.0.0.1:11434/v1" })).toThrow();
  });
});
