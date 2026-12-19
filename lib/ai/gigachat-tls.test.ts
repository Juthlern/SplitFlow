import { getCACertificates } from "node:tls";
import { afterEach, describe, expect, it, vi } from "vitest";
import { gigaChatTransport } from "./gigachat-tls";

vi.mock("server-only", () => ({}));

afterEach(() => vi.unstubAllGlobals());

describe("GigaChat TLS transport", () => {
  it("uses the default transport when a CA bundle is not configured", () => {
    expect(gigaChatTransport()).toBe(fetch);
  });

  it("sets a scoped dispatcher for official HTTPS origins and refuses redirects", async () => {
    const request = vi.fn(async () => new Response(null, { status: 401 }));
    vi.stubGlobal("fetch", request);
    const transport = gigaChatTransport(getCACertificates("bundled")[0]);
    for (const url of ["https://ngw.devices.sberbank.ru:9443/api/v2/oauth", "https://api.giga.chat/v1/models"]) {
      expect((await transport(new URL(url), { redirect: "follow" })).status).toBe(401);
      expect(request).toHaveBeenLastCalledWith(new URL(url), expect.objectContaining({
        dispatcher: expect.anything(), redirect: "error",
      }));
    }
    for (const url of ["http://api.giga.chat/v1/models", "https://api.giga.chat.evil.invalid/v1", "https://ngw.devices.sberbank.ru/api/v2/oauth"]) {
      await expect(transport(url)).rejects.toThrow("Invalid GigaChat TLS destination.");
    }
    expect(request).toHaveBeenCalledTimes(2);
  });

  it("fails closed for malformed CA configuration", () => {
    expect(() => gigaChatTransport("invalid")).toThrow("Invalid GigaChat CA bundle.");
  });
});
