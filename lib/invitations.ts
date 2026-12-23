const invitePattern = /^[0-9a-f]{64}$/i;

export type InvitationStatus = "active" | "expired" | "revoked";
export function invitationStatus(expiresAt: string, revokedAt: string | null, now = Date.now()): InvitationStatus {
  if (revokedAt !== null) return "revoked";
  const expiry = Date.parse(expiresAt);
  return Number.isFinite(expiry) && expiry > now ? "active" : "expired";
}
export const PENDING_INVITE_KEY = "splitflow.pending-invite.v1";
const pendingLifetimeMs = 30 * 60 * 1000;

export function normalizeInviteCode(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const code = value.trim();
  return invitePattern.test(code) ? code.toLowerCase() : null;
}

export function inviteCodeFromHash(hash: string): string | null {
  return hash.startsWith("#") ? normalizeInviteCode(hash.slice(1)) : null;
}

/** A fragment stays in the browser, never in the HTTP request or the referrer. */
export function invitationLink(origin: string, value: string): string {
  const code = normalizeInviteCode(value);
  const base = new URL(origin);
  if (!code || !["https:", "http:"].includes(base.protocol)) throw new Error("Invalid invitation.");
  const url = new URL("/join", base.origin);
  url.hash = code;
  return url.toString();
}

export function encodePendingInvitation(value: string, now: number): string {
  const code = normalizeInviteCode(value);
  if (!code || !Number.isSafeInteger(now)) throw new Error("Invalid pending invitation.");
  return JSON.stringify({ code, expiresAt: now + pendingLifetimeMs });
}

export function decodePendingInvitation(raw: string | null, now: number): string | null {
  if (!raw) return null;
  try {
    const entry: unknown = JSON.parse(raw);
    if (!entry || typeof entry !== "object" || !("expiresAt" in entry) || !("code" in entry)) return null;
    const { code, expiresAt } = entry;
    if (typeof expiresAt !== "number" || !Number.isSafeInteger(expiresAt) ||
      expiresAt <= now || expiresAt > now + pendingLifetimeMs) return null;
    return normalizeInviteCode(code);
  } catch {
    return null;
  }
}
