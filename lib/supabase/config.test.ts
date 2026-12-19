import { afterEach, describe, expect, it, vi } from "vitest";
import { isAllowedAppOrigin } from "./config";

afterEach(() => vi.unstubAllEnvs());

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
