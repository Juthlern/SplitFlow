import { describe, expect, it } from "vitest";
import { decodePendingInvitation, encodePendingInvitation, invitationLink, inviteCodeFromHash, normalizeInviteCode, invitationStatus } from "./invitations";

const code = "ab".repeat(32);
const now = 1760000000000;

describe("invitation links", () => {
  it("uses only the same-origin join route and a fragment", () => {
    const url = new URL(invitationLink("https://example.test/groups/not-shared?x=1", code));
    expect(url.origin).toBe("https://example.test");
    expect(url.pathname).toBe("/join");
    expect(url.search).toBe("");
    expect(url.hash).toBe(`#${code}`);
    expect(inviteCodeFromHash(url.hash)).toBe(code);
    expect(invitationLink("http://127.0.0.1:3000", code)).toBe(`http://127.0.0.1:3000/join#${code}`);
  });
  it("normalizes the existing 64-hex code without accepting extra parameters", () => {
    expect(normalizeInviteCode(` ${code.toUpperCase()} `)).toBe(code);
    expect(inviteCodeFromHash(`#${code}?next=https://evil.test`)).toBeNull();
    expect(inviteCodeFromHash("#https://evil.test")).toBeNull();
    expect(normalizeInviteCode(null)).toBeNull();
    expect(normalizeInviteCode("a".repeat(63))).toBeNull();
    expect(normalizeInviteCode("a".repeat(65))).toBeNull();
    expect(() => invitationLink("javascript:alert(1)", code)).toThrow();
    expect(() => invitationLink("https://example.test", "invalid")).toThrow();
  });
  it("retains a pending code for login in the same tab for at most 30 minutes", () => {
    const raw = encodePendingInvitation(code, now);
    expect(decodePendingInvitation(raw, now + 10)).toBe(code);
    expect(decodePendingInvitation(raw, now + 30 * 60 * 1000)).toBeNull();
    expect(decodePendingInvitation(raw, now - 1)).toBeNull();
  });
  it("rejects malformed or forged browser state", () => {
    expect(decodePendingInvitation("invalid json", now)).toBeNull();
    expect(decodePendingInvitation(JSON.stringify({ code, expiresAt: now + 86400000 }), now)).toBeNull();
    expect(decodePendingInvitation(JSON.stringify({ code: "bad", expiresAt: now + 10 }), now)).toBeNull();
    expect(decodePendingInvitation("null", now)).toBeNull();
  });
});

describe("invitation lifecycle display", () => {
  const expiry = "2026-12-30T12:00:00Z";
  const boundary = Date.parse(expiry);
  it("marks a code active strictly before expiry", () => {
    expect(invitationStatus(expiry, null, boundary - 1)).toBe("active");
  });
  it("marks a code expired at and after expiry", () => {
    expect(invitationStatus(expiry, null, boundary)).toBe("expired");
    expect(invitationStatus(expiry, null, boundary + 1)).toBe("expired");
  });
  it("prioritizes revocation and fails closed on invalid timestamps", () => {
    expect(invitationStatus(expiry, "2026-12-23T12:00:00Z", boundary - 1)).toBe("revoked");
    expect(invitationStatus("invalid", null, boundary)).toBe("expired");
  });
});
