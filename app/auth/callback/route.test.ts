import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "./route";

const mocks = vi.hoisted(() => ({ createClient: vi.fn(), exchangeCodeForSession: vi.fn() }));
vi.mock("../../../lib/supabase/server", () => ({ createClient: mocks.createClient }));

const origin = "https://splitflow.example.org";
const callback = (query = "") => new Request(`https://untrusted.example.org/auth/callback${query}`, {
  headers: { "x-forwarded-host": "untrusted.example.org" },
});

function expectRedirect(response: Response, path: string) {
  expect(response.status).toBe(307);
  expect(response.headers.get("location")).toBe(origin + path);
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  expect(response.headers.get("referrer-policy")).toBe("no-referrer");
}

describe("Google OAuth callback", () => {
  beforeEach(() => {
    vi.stubEnv("APP_ORIGIN", origin);
    vi.stubEnv("GOOGLE_OAUTH_ENABLED", "true");
    vi.stubEnv("SPLITFLOW_DEFENSE", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://supabase.example.org");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "synthetic-publishable-key");
    mocks.createClient.mockReset().mockResolvedValue({ auth: { exchangeCodeForSession: mocks.exchangeCodeForSession } });
    mocks.exchangeCodeForSession.mockReset().mockResolvedValue({ data: { session: {} }, error: null });
  });

  afterEach(() => vi.unstubAllEnvs());

  it("rejects direct calls when Google OAuth is disabled or the defense mode is active", async () => {
    vi.stubEnv("GOOGLE_OAUTH_ENABLED", undefined);
    expectRedirect(await GET(callback("?code=synthetic-code")), "/login?notice=oauth");
    vi.stubEnv("GOOGLE_OAUTH_ENABLED", "true");
    vi.stubEnv("SPLITFLOW_DEFENSE", "1");
    expectRedirect(await GET(callback("?code=synthetic-code")), "/login?notice=oauth");
    expect(mocks.createClient).not.toHaveBeenCalled();
  });

  it("exchanges the code and always redirects to groups on the configured origin", async () => {
    expectRedirect(await GET(callback("?code=synthetic-code&next=//untrusted.example.org")), "/groups");
    expect(mocks.exchangeCodeForSession).toHaveBeenCalledExactlyOnceWith("synthetic-code", undefined);
  });

  it("passes the optional Supabase flow identifier to the exchange", async () => {
    expectRedirect(await GET(callback("?code=synthetic-code&sb_flow_id=synthetic-flow")), "/groups");
    expect(mocks.exchangeCodeForSession).toHaveBeenCalledExactlyOnceWith("synthetic-code", { flowId: "synthetic-flow" });
  });

  it.each([
    "", "?code=", "?code=%20", "?error=access_denied&code=synthetic-code",
    "?error_code=server_error", "?error_description=private-provider-message&code=synthetic-code",
    "?code=a&code=b", "?code=synthetic-code&sb_flow_id=bad",
    "?code=synthetic-code&sb_flow_id=synthetic-flow&sb_flow_id=other-flow",
    "?token_hash=synthetic-token&type=email",
  ])("rejects malformed or cancelled callbacks without an exchange (%s)", async (query) => {
    expectRedirect(await GET(callback(query)), "/login?notice=oauth");
    expect(mocks.createClient).not.toHaveBeenCalled();
  });

  it("handles absent connection settings", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    expectRedirect(await GET(callback("?code=synthetic-code")), "/login?notice=oauth");
    expect(mocks.createClient).not.toHaveBeenCalled();
  });

  it.each(["flow_state_expired", "bad_code_verifier", "pkce_code_verifier_not_found"])(
    "shows a generic notice for an invalid, expired or reused code: %s", async (code) => {
      mocks.exchangeCodeForSession.mockResolvedValue({ data: { session: null }, error: { code } });
      expectRedirect(await GET(callback("?code=synthetic-code&next=https://untrusted.example.org")), "/login?notice=oauth");
    },
  );

  it("does not accept an empty session or expose a transport error", async () => {
    mocks.exchangeCodeForSession.mockResolvedValueOnce({ data: { session: null }, error: null });
    expectRedirect(await GET(callback("?code=synthetic-code")), "/login?notice=oauth");
    mocks.exchangeCodeForSession.mockRejectedValueOnce(new Error("private provider response"));
    expectRedirect(await GET(callback("?code=synthetic-code")), "/login?notice=oauth");
  });
});
