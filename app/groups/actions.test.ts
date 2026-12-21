import { beforeEach, describe, expect, it, vi } from "vitest";
import { joinGroup } from "./actions";

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), requireUser: vi.fn(), redirect: vi.fn(), revalidatePath: vi.fn() }));
vi.mock("../../lib/supabase/auth", () => ({ requireUser: mocks.requireUser }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));

const code = "ab".repeat(32);
const groupId = "00000000-0000-4000-8000-000000000001";
function form(value: string) {
  const data = new FormData();
  data.set("code", value);
  return data;
}

describe("authenticated invitation acceptance", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.requireUser.mockResolvedValue({ supabase: { rpc: mocks.rpc }, userId: "test-user" });
    mocks.redirect.mockImplementation(() => { throw new Error("framework redirect"); });
  });
  it("uses the existing RPC and redirects to its returned group", async () => {
    mocks.rpc.mockResolvedValue({ data: groupId, error: null });
    await expect(joinGroup({}, form(code.toUpperCase()))).rejects.toThrow("framework redirect");
    expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith("join_group", { p_code: code });
    expect(mocks.revalidatePath).toHaveBeenCalledExactlyOnceWith("/groups");
    expect(mocks.redirect).toHaveBeenCalledExactlyOnceWith(`/groups/${groupId}`);
  });
  it("rejects malformed or URL-shaped values without calling the RPC", async () => {
    expect(await joinGroup({}, form("https://example.test/join#" + code))).toHaveProperty("error");
    expect(mocks.rpc).not.toHaveBeenCalled();
    expect(mocks.redirect).not.toHaveBeenCalled();
  });
  it("reports invalid or revoked invitations without a redirect", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { code: "22023" } });
    expect(await joinGroup({}, form(code))).toEqual({ error: "Код неверный или приглашение больше не действует." });
    expect(mocks.redirect).not.toHaveBeenCalled();
  });
  it("still requires a user before accepting an invitation", async () => {
    mocks.requireUser.mockRejectedValue(new Error("not authenticated"));
    await expect(joinGroup({}, form(code))).rejects.toThrow("not authenticated");
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});
