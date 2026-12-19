import "server-only";

import { X509Certificate } from "node:crypto";
import { getCACertificates } from "node:tls";
import { Agent } from "undici";

const officialOrigins = new Set([
  "https://ngw.devices.sberbank.ru:9443",
  "https://api.giga.chat",
]);

// Extend Node's trust only for connections to the official GigaChat endpoints.
// Vercel can supply the public CA bundle as a multiline environment variable.
export function gigaChatTransport(caPem?: string): typeof fetch {
  if (!caPem?.trim()) return fetch;
  const certificates = caPem.match(/-----BEGIN CERTIFICATE-----[\s\S]*?-----END CERTIFICATE-----/g);
  if (!certificates?.length || certificates.some((pem) => !new X509Certificate(pem).ca)) {
    throw new Error("Invalid GigaChat CA bundle.");
  }
  const dispatcher = new Agent({
    connect: { ca: [...getCACertificates("default"), ...certificates], rejectUnauthorized: true },
  });
  return async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : input);
    if (!officialOrigins.has(url.origin)) throw new Error("Invalid GigaChat TLS destination.");
    const options = { ...init, dispatcher, redirect: "error" as const };
    return fetch(input, options);
  };
}
