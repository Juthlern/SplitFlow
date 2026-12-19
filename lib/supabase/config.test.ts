import { afterEach, describe, expect, it, vi } from "vitest";
import { isAllowedAppOrigin, isGoogleOAuthEnabled } from "./config";

afterEach(() => vi.unstubAllEnvs());

describe("Google provider readiness", () => {
  it("is opt-in and disabled in the defense environment", () => {
    vi.stubEnv("GOOGLE_OAUTH_ENABLED", undefined);
    vi.stubEnv("SPLITFLOW_DEFENSE", "");
    expect(isGoogleOAuthEnabled()).toBe(false);
    vi.stubEnv("GOOGLE_OAUTH_ENABLED", "true");
    expect(isGoogleOAuthEnabled()).toBe(true);
    vi.stubEnv("SPLITFLOW_DEFENSE", "1");
    expect(isGoogleOAuthEnabled()).toBe(false);
  });
});

describe("configured application origin", () => {
  it("uses the defense address independently of Next's internal hostname", () => {
    vi.stubEnv("APP_ORIGIN", "http://127.0.0.1:3000");
    expect(isAllowedAppOrigin("http://127.0.0.1:3000")).toBe(true);
    expect(isAllowedAppOrigin("http://localhost:3000")).toBe(false);
    expect(isAllowedAppOrigin("https://127.0.0.1:3000")).toBe(false);
  });

  it("allows only the production origin and retains non-browser request handling", () => {
    vi.stubEnv("APP_ORIGIN", "https://splitflow.example.org");
    expect(isAllowedAppOrigin("https://splitflow.example.org")).toBe(true);
    expect(isAllowedAppOrigin("https://outside.example.org")).toBe(false);
    expect(isAllowedAppOrigin("null")).toBe(false);
    expect(isAllowedAppOrigin(null)).toBe(true);
  });
});
