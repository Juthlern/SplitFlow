import { describe, expect, it, vi } from "vitest";
import { analyzeMonth } from "../domain/analytics";
import { buildAnalyticsContext } from "./context";
import { GigaChatProvider } from "./gigachat";
import { withRequestLimit } from "./provider";

vi.mock("server-only", () => ({}));

const context = buildAnalyticsContext(analyzeMonth([], "2026-04", "2026-04-04", null));
const settings = {
  oauthURL: "https://oauth.invalid/api/v2/oauth", baseURL: "https://giga.invalid/v1", model: "GigaChat-2",
  scope: "GIGACHAT_API_PERS", authorizationKey: "fake-basic-key", timeoutMs: 2000,
};
const completion = () => Response.json({
  choices: [{ finish_reason: "stop", message: { content: '{"focus":"structure","recommendations":["track_more"]}' } }],
  usage: { prompt_tokens: 17, completion_tokens: 9, total_tokens: 26 },
});

describe("GigaChat adapter", () => {
  it("sends documented OAuth headers and encodes scope, caches the token and extracts usage", async () => {
    const oauth = vi.fn(async () => Response.json({ access_token: "fake-access", expires_at: 1_800_000 }));
    const transport = vi.fn<typeof fetch>(async (url) => String(url) === settings.oauthURL ? oauth() : completion());
    const adapter = new GigaChatProvider(settings, transport, () => 0);
    expect(await adapter.summarize(context)).toMatchObject({ status: "ok", usage: { totalTokens: 26 } });
    expect(await adapter.summarize(context)).toMatchObject({ status: "ok" });
    expect(oauth).toHaveBeenCalledTimes(1);
    const auth = transport.mock.calls[0][1]!;
    const headers = new Headers(auth.headers);
    expect(headers.get("Authorization")).toBe("Basic fake-basic-key");
    expect(headers.get("RqUID")).toMatch(/^[a-f0-9-]{36}$/);
    expect(String(auth.body)).toBe("scope=GIGACHAT_API_PERS");
    expect(new Headers(transport.mock.calls[1][1]?.headers).get("Authorization")).toBe("Bearer fake-access");
    expect(String(transport.mock.calls[1][0])).toBe("https://giga.invalid/v1/chat/completions");
  });

  it("refreshes before expiry and coalesces parallel refreshes", async () => {
    let time = 0;
    let requested = 0;
    const transport = vi.fn<typeof fetch>(async (url) => {
      if (String(url) !== settings.oauthURL) return completion();
      requested++;
      await new Promise((resolve) => setTimeout(resolve, 5));
      return Response.json({ access_token: `token-${requested}`, expires_at: time + 1_800_000 });
    });
    const adapter = new GigaChatProvider(settings, transport, () => time);
    await adapter.summarize(context);
    time = 1_750_000;
    const output = await Promise.all([adapter.summarize(context), adapter.summarize(context), adapter.summarize(context)]);
    expect(output.every(({ status }) => status === "ok")).toBe(true);
    expect(requested).toBe(2);
    time += 1_800_001;
    await adapter.summarize(context);
    expect(requested).toBe(3);
  });

  it("classifies rejected credentials and discards a rejected bearer without retrying the call", async () => {
    for (const status of [401, 403]) {
      const bad = new GigaChatProvider(settings, async () => new Response(null, { status }), () => 0);
      expect(await bad.summarize(context)).toEqual({ status: "unauthorized" });
    }
    let count = 0;
    const transport = vi.fn<typeof fetch>(async (url) => String(url) === settings.oauthURL
      ? Response.json({ access_token: `token-${++count}`, expires_at: 1_800_000 })
      : new Response(null, { status: 401 }));
    const adapter = new GigaChatProvider(settings, transport, () => 0);
    expect(await adapter.summarize(context)).toEqual({ status: "unauthorized" });
    expect(transport).toHaveBeenCalledTimes(2);
    await adapter.summarize(context);
    expect(count).toBe(2);
  });

  it.each([[429, "rate_limited"], [500, "unavailable"], [502, "unavailable"]])(
    "classifies inference HTTP %s", async (status, expected) => {
      const adapter = new GigaChatProvider(settings, async (url) =>
        String(url) === settings.oauthURL
          ? Response.json({ access_token: "token", expires_at: 1_800_000 })
          : new Response(null, { status }), () => 0);
      expect(await adapter.summarize(context)).toEqual({ status: expected });
    },
  );

  it("aborts a stalled OAuth call and rejects invalid response shapes or huge payloads", async () => {
    const stalled = new GigaChatProvider({ ...settings, timeoutMs: 20 }, async (_url, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(init.signal?.reason), { once: true });
      }), () => 0);
    expect(await stalled.summarize(context)).toEqual({ status: "timeout" });

    for (const response of [Response.json({ choices: [] }), new Response("x".repeat(17_000))]) {
      const adapter = new GigaChatProvider(settings, async (url) => String(url) === settings.oauthURL
        ? Response.json({ access_token: "token", expires_at: 1_800_000 }) : response, () => 0);
      expect(await adapter.summarize(context)).toEqual({ status: "unavailable" });
    }
    const expired = new GigaChatProvider(settings, async () => Response.json({ access_token: "stale", expires_at: 1 }), () => 2);
    expect(await expired.summarize(context)).toEqual({ status: "unavailable" });
  });

  it("sends a fixed anonymous prompt with only the requested tone for each draft", async () => {
    const wording = "Подскажите, когда вам будет удобно вернуть долг?";
    const transport = vi.fn<typeof fetch>(async (url) => String(url) === settings.oauthURL
      ? Response.json({ access_token: "fake-access", expires_at: 1_800_000 })
      : Response.json({ choices: [{ finish_reason: "stop", message: { content: wording } }] }));
    const adapter = new GigaChatProvider(settings, transport, () => 0);
    for (const tone of ["friendly", "neutral", "business"] as const) {
      expect(await adapter.draftReminder(tone)).toEqual({ status: "ok", source: "remote", text: wording });
    }
    const payloads = transport.mock.calls.slice(1).map(([, init]) => JSON.parse(String(init?.body)));
    expect(payloads.map(({ messages }) => messages[1].content)).toEqual([
      "Дружелюбный и тёплый, на ты.", "Нейтральный и вежливый, на вы.", "Деловой и сдержанный, на вы.",
    ]);
    expect(new Set(payloads.map(({ messages }) => messages[0].content)).size).toBe(1);
    expect(payloads.every(({ messages, max_tokens }) =>
      messages.length === 2 && !messages[0].content.includes("[[NAME]]") && !messages[0].content.includes("[[AMOUNT]]") && max_tokens === 180,
    )).toBe(true);
    expect(transport).toHaveBeenCalledTimes(4);
  });

  it.each([
    ["invalid JSON", () => new Response("{private-response"), "response_format"],
    ["invalid envelope", () => Response.json({ choices: [] }), "response_format"],
    ["empty content", () => Response.json({ choices: [{ message: { content: "" } }] }), "response_length"],
    ["overlong content", () => Response.json({ choices: [{ message: { content: "а".repeat(2001) } }] }), "response_length"],
    ["overlong body", () => new Response("x".repeat(17_000)), "response_length"],
    ["truncated completion", () => Response.json({ choices: [{ message: { content: "Тест" }, finish_reason: "length" }] }), "response_length"],
    ["other incomplete completion", () => Response.json({ choices: [{ message: { content: "Тест" }, finish_reason: "content_filter" }] }), "response_incomplete"],
  ] as const)("diagnoses %s for reminders while preserving the analysis outcome", async (_label, reply, responseIssue) => {
    const adapter = new GigaChatProvider(settings, async (url) =>
      String(url) === settings.oauthURL ? Response.json({ access_token: "fake-access", expires_at: 1_800_000 }) : reply(), () => 0);
    expect(await adapter.draftReminder("neutral")).toEqual({ status: "unavailable", responseIssue });
    expect(await adapter.summarize(context)).toEqual({ status: "unavailable" });
  });

  it("distinguishes provider HTTP errors from malformed reminder responses", async () => {
    const adapter = new GigaChatProvider(settings, async (url) =>
      String(url) === settings.oauthURL
        ? Response.json({ access_token: "fake-access", expires_at: 1_800_000 })
        : new Response("private response body", { status: 429 }), () => 0);
    expect(await adapter.draftReminder("business")).toEqual({ status: "rate_limited" });
  });

  it("shares the process rate limit between summaries and reminders", async () => {
    const transport = vi.fn<typeof fetch>(async (url) => String(url) === settings.oauthURL
      ? Response.json({ access_token: "fake-access", expires_at: 1_800_000 })
      : completion());
    const limited = withRequestLimit(new GigaChatProvider(settings, transport, () => 0), 1, () => 0);
    expect((await limited.draftReminder?.("neutral"))?.status).toBe("ok");
    expect(await limited.summarize(context)).toEqual({ status: "rate_limited" });
    expect(transport).toHaveBeenCalledTimes(2);
  });
});
