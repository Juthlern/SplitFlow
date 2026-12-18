import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { signInWithGoogle } from "./actions";

const mocks = vi.hoisted(() => ({ signInWithOAuth: vi.fn(), redirect: vi.fn() }));
vi.mock("../../lib/supabase/server", () => ({
  createClient: async () => ({ auth: { signInWithOAuth: mocks.signInWithOAuth } }),
}));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));

describe("Google sign-in action", () => {
  const projectUrl = "https://supabase.example.org";
  const appOrigin = "https://splitflow.example.org";
  const authorizationUrl = projectUrl + "/auth/v1/authorize?provider=google";
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", projectUrl);
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "synthetic-publishable-key");
    vi.stubEnv("APP_ORIGIN", appOrigin);
    mocks.signInWithOAuth.mockReset().mockResolvedValue({ data: { url: authorizationUrl }, error: null });
    mocks.redirect.mockReset().mockImplementation(() => { throw new Error("framework redirect"); });
  });
  afterEach(() => vi.unstubAllEnvs());

  it("requests only identity scopes and a fixed callback on the server", async () => {
    await expect(signInWithGoogle()).rejects.toThrow("framework redirect");
    expect(mocks.signInWithOAuth).toHaveBeenCalledExactlyOnceWith({
      provider: "google",
      options: {
        redirectTo: appOrigin + "/auth/callback",
        scopes: "openid email profile",
        queryParams: { access_type: "online" },
      },
    });
    expect(mocks.redirect).toHaveBeenCalledExactlyOnceWith(authorizationUrl);
  });

  it.each(["https://untrusted.example.org/auth/v1/authorize", projectUrl + "/other", "malformed-url"])(
    "rejects an invalid authorization endpoint: %s", async (url) => {
      mocks.signInWithOAuth.mockResolvedValue({ data: { url }, error: null });
      expect(await signInWithGoogle()).toHaveProperty("error");
      expect(mocks.redirect).not.toHaveBeenCalled();
    },
  );

  it("handles configuration and provider failures without leaking provider details", async () => {
    mocks.signInWithOAuth.mockResolvedValueOnce({ data: { url: null }, error: { message: "private details" } });
    expect(await signInWithGoogle()).toEqual({ error: "Не удалось начать вход через Google. Попробуйте позже." });
    mocks.signInWithOAuth.mockRejectedValueOnce(new Error("private details"));
    expect(await signInWithGoogle()).toEqual({ error: "Не удалось начать вход через Google. Попробуйте позже." });
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    expect(await signInWithGoogle()).toEqual({ error: "Подключение Supabase ещё не настроено." });
    expect(mocks.redirect).not.toHaveBeenCalled();
  });
});
