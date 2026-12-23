import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { signIn, signInWithGoogle, signUp, signOut } from "./actions";

const mocks = vi.hoisted(() => ({
  signInWithOAuth: vi.fn(), signInWithPassword: vi.fn(), signUp: vi.fn(), signOut: vi.fn(), redirect: vi.fn(),
}));
vi.mock("../../lib/supabase/server", () => ({
  createClient: async () => ({ auth: {
    signInWithOAuth: mocks.signInWithOAuth, signInWithPassword: mocks.signInWithPassword, signUp: mocks.signUp, signOut: mocks.signOut,
  } }),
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
    vi.stubEnv("GOOGLE_OAUTH_ENABLED", "true");
    vi.stubEnv("SPLITFLOW_DEFENSE", "");
    mocks.signInWithOAuth.mockReset().mockResolvedValue({ data: { url: authorizationUrl }, error: null });
    mocks.redirect.mockReset().mockImplementation(() => { throw new Error("framework redirect"); });
  });
  afterEach(() => vi.unstubAllEnvs());

  it("does not start Google OAuth by default or in defense mode", async () => {
    vi.stubEnv("GOOGLE_OAUTH_ENABLED", undefined);
    expect(await signInWithGoogle()).toHaveProperty("error");
    vi.stubEnv("GOOGLE_OAUTH_ENABLED", "true");
    vi.stubEnv("SPLITFLOW_DEFENSE", "1");
    expect(await signInWithGoogle()).toHaveProperty("error");
    expect(mocks.signInWithOAuth).not.toHaveBeenCalled();
    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  it("retains email sign-in and confirmation-based registration while Google is disabled", async () => {
    vi.stubEnv("GOOGLE_OAUTH_ENABLED", "false");
    mocks.signInWithPassword.mockReset().mockResolvedValue({ error: null });
    mocks.signUp.mockReset().mockResolvedValue({ data: { session: null }, error: null });
    const form = new FormData();
    form.set("email", "synthetic@example.org");
    form.set("password", "synthetic-password");
    await expect(signIn({}, form)).rejects.toThrow("framework redirect");
    expect(mocks.signInWithPassword).toHaveBeenCalledExactlyOnceWith({
      email: "synthetic@example.org", password: "synthetic-password",
    });
    expect(mocks.redirect).toHaveBeenCalledExactlyOnceWith("/groups");
    form.set("displayName", "Синтетический участник");
    expect(await signUp({}, form)).toHaveProperty("message");
    expect(mocks.signUp).toHaveBeenCalledExactlyOnceWith({
      email: "synthetic@example.org", password: "synthetic-password",
      options: { data: { display_name: "Синтетический участник" }, emailRedirectTo: appOrigin + "/auth/confirm" },
    });
    expect(mocks.signInWithOAuth).not.toHaveBeenCalled();
  });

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

  it("returns pilot guidance for a new and an existing email address", async () => {
    const form = new FormData();
    form.set("email", "synthetic@example.org");
    form.set("password", "synthetic-password");
    form.set("displayName", "Синтетический участник");
    mocks.signUp.mockReset()
      .mockResolvedValueOnce({ data: { session: null }, error: null })
      .mockResolvedValueOnce({ data: { session: null }, error: { code: "user_already_exists" } });
    const registered = await signUp({}, form);
    expect(await signUp({}, form)).toEqual(registered);
    expect(registered.message).toMatch(/Если регистрация доступна/);
    expect(registered.message).toMatch(/подтверждение email не требуется/);
    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  it("handles password Auth network failures and unknown errors without exposing internals", async () => {
    const form = new FormData();
    form.set("email", "synthetic@example.org");
    form.set("password", "synthetic-password");
    form.set("displayName", "Синтетический участник");
    mocks.signInWithPassword.mockReset().mockRejectedValueOnce(new Error("internal details"));
    mocks.signUp.mockReset().mockRejectedValueOnce(new Error("internal details"));
    expect(await signIn({}, form)).toEqual(await signUp({}, form));
    mocks.signUp.mockResolvedValueOnce({ data: { session: null }, error: { code: "internal_details" } });
    expect(await signUp({}, form)).toEqual({ error: "Не удалось выполнить запрос. Повторите попытку позже." });
    expect(mocks.redirect).not.toHaveBeenCalled();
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

describe("sign-out action", () => {
  beforeEach(() => {
    mocks.signOut.mockReset().mockResolvedValue({ error: null });
    mocks.redirect.mockReset().mockImplementation(() => { throw new Error("framework redirect"); });
  });
  it("signs out the local session and redirects to login", async () => {
    await expect(signOut()).rejects.toThrow("framework redirect");
    expect(mocks.signOut).toHaveBeenCalledExactlyOnceWith({ scope: "local" });
    expect(mocks.redirect).toHaveBeenCalledExactlyOnceWith("/login");
  });
  it("reports transport errors and does not redirect", async () => {
    mocks.signOut.mockRejectedValue(new Error("private internals"));
    expect(await signOut()).toEqual({ error: "Не удалось связаться с сервером авторизации. Проверьте подключение к интернету и повторите попытку." });
    expect(mocks.redirect).not.toHaveBeenCalled();
  });
  it("reports auth errors without disclosing details", async () => {
    mocks.signOut.mockResolvedValue({ error: { code: "internal_details" } });
    expect(await signOut()).toEqual({ error: "Не удалось выполнить запрос. Повторите попытку позже." });
    expect(mocks.redirect).not.toHaveBeenCalled();
  });
});
