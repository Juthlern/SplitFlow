import { createHash } from "node:crypto";
import { combineChunks, createServerClient, stringFromBase64URL } from "@supabase/ssr";
import { describe, expect, it, vi } from "vitest";
import { withoutProviderTokens } from "./auth-transport";

const projectUrl = "https://supabase.example.org";

describe("server Auth transport", () => {
  it("preserves the Supabase session and removes only third-party provider tokens", async () => {
    const response = Response.json({
      access_token: "synthetic-access", refresh_token: "synthetic-refresh",
      provider_token: "synthetic-provider", provider_refresh_token: "synthetic-provider-refresh",
    });
    const transport = vi.fn<typeof fetch>().mockResolvedValue(response);
    const result = await withoutProviderTokens(projectUrl, transport)(projectUrl + "/auth/v1/token?grant_type=pkce");
    expect(await result.json()).toEqual({ access_token: "synthetic-access", refresh_token: "synthetic-refresh" });
  });

  it("leaves other responses and unsuccessful Auth requests untouched", async () => {
    const rpc = Response.json({ id: 1 });
    const failure = Response.json({ error: "expired" }, { status: 400 });
    const passwordSession = Response.json({ access_token: "synthetic-access" });
    const transport = vi.fn<typeof fetch>().mockResolvedValueOnce(rpc).mockResolvedValueOnce(failure).mockResolvedValueOnce(passwordSession);
    const fetchAuth = withoutProviderTokens(projectUrl, transport);
    expect(await fetchAuth(projectUrl + "/rest/v1/groups")).toBe(rpc);
    expect(await fetchAuth(projectUrl + "/auth/v1/token?grant_type=pkce")).toBe(failure);
    expect(await fetchAuth(projectUrl + "/auth/v1/token?grant_type=password")).toBe(passwordSession);
  });

  it("uses the real SSR client with PKCE and persists no Google provider tokens", async () => {
    const cookies = new Map<string, string>();
    const storageKey = "splitflow-test-session";
    const transport = vi.fn<typeof fetch>().mockResolvedValue(Response.json({
      access_token: "synthetic-supabase-access", refresh_token: "synthetic-supabase-refresh",
      token_type: "bearer", expires_in: 3600, user: { id: "synthetic-user", aud: "authenticated", role: "authenticated" },
      provider_token: "synthetic-google-access", provider_refresh_token: "synthetic-google-refresh",
    }));
    const createClient = () => createServerClient(projectUrl, "synthetic-publishable-key", {
      cookieOptions: { name: storageKey },
      global: { fetch: withoutProviderTokens(projectUrl, transport) },
      cookies: {
        getAll: () => [...cookies].map(([name, value]) => ({ name, value })),
        setAll: (changes) => {
          for (const { name, value } of changes) {
            if (value) cookies.set(name, value);
            else cookies.delete(name);
          }
        },
      },
    });

    const { data: start, error: startError } = await createClient().auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: "https://splitflow.example.org/auth/callback", scopes: "openid email profile" },
    });
    expect(startError).toBeNull();
    if (!start.url) throw new Error("Missing authorization URL.");
    const authorization = new URL(start.url);
    expect(authorization.origin + authorization.pathname).toBe(projectUrl + "/auth/v1/authorize");
    expect(authorization.searchParams.get("code_challenge_method")).toBe("s256");
    expect(authorization.searchParams.get("redirect_to")).toBe("https://splitflow.example.org/auth/callback");
    expect(transport).not.toHaveBeenCalled();
    expect([...cookies.keys()].some((name) => name.includes("code-verifier"))).toBe(true);

    // A fresh server client reads the verifier from the browser cookie jar.
    const { data, error } = await createClient().auth.exchangeCodeForSession("synthetic-code");
    expect(error).toBeNull();
    expect(data.session?.access_token).toBe("synthetic-supabase-access");
    const [, options] = transport.mock.calls[0];
    const body = JSON.parse(String(options?.body));
    expect(body.auth_code).toBe("synthetic-code");
    expect(createHash("sha256").update(body.code_verifier).digest("base64url"))
      .toBe(authorization.searchParams.get("code_challenge"));
    const encoded = await combineChunks(storageKey, (name) => cookies.get(name));
    expect(encoded?.startsWith("base64-")).toBe(true);
    const session = JSON.parse(stringFromBase64URL(encoded!.slice("base64-".length)));
    expect(session).toMatchObject({ access_token: "synthetic-supabase-access", refresh_token: "synthetic-supabase-refresh" });
    expect(session).not.toHaveProperty("provider_token");
    expect(session).not.toHaveProperty("provider_refresh_token");
    expect(await combineChunks(storageKey + "-code-verifier", (name) => cookies.get(name))).toBeFalsy();
    const replay = await createClient().auth.exchangeCodeForSession("synthetic-code");
    expect(replay.error).not.toBeNull();
    expect(transport).toHaveBeenCalledTimes(1);
  });
});
