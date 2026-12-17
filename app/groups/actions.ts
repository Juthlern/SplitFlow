"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import type { FormState } from "@/lib/forms";
import { requireUser } from "@/lib/supabase/auth";

const groupName = z.string().trim().min(1).max(80);
const inviteCode = z.string().trim().regex(/^[0-9a-f]{64}$/i).transform((value) => value.toLowerCase());
const id = z.uuid();

export async function createGroup(_state: FormState, formData: FormData): Promise<FormState> {
  const { supabase } = await requireUser();
  const name = groupName.safeParse(formData.get("name"));
  if (!name.success) return { error: "Введите название группы до 80 символов." };

  const { data, error } = await supabase.rpc("create_group", { p_name: name.data });
  if (error || !data) return { error: "Не удалось создать группу. Повторите попытку." };
  revalidatePath("/groups");
  redirect(`/groups/${data}`);
}

export async function joinGroup(_state: FormState, formData: FormData): Promise<FormState> {
  const { supabase } = await requireUser();
  const code = inviteCode.safeParse(formData.get("code"));
  if (!code.success) return { error: "Проверьте код приглашения." };

  const { data, error } = await supabase.rpc("join_group", { p_code: code.data });
  if (error?.code === "22023") return { error: "Код неверный или приглашение больше не действует." };
  if (error || !data) return { error: "Не удалось вступить в группу. Повторите попытку." };
  revalidatePath("/groups");
  redirect(`/groups/${data}`);
}

export async function createInvite(_state: FormState, formData: FormData): Promise<FormState> {
  const { supabase } = await requireUser();
  const group = id.safeParse(formData.get("groupId"));
  if (!group.success) return { error: "Группа не найдена." };

  const { data, error } = await supabase.rpc("create_invite", { p_group_id: group.data });
  if (error?.code === "42501") return { error: "Создавать приглашения может только владелец." };
  if (error || !data) return { error: "Не удалось создать приглашение." };
  revalidatePath(`/groups/${group.data}`);
  return { inviteCode: data };
}

export async function revokeInvite(_state: FormState, formData: FormData): Promise<FormState> {
  const { supabase } = await requireUser();
  const input = z.object({ groupId: id, inviteId: id }).safeParse(Object.fromEntries(formData));
  if (!input.success) return { error: "Приглашение не найдено." };

  const { error } = await supabase.rpc("revoke_invite", {
    p_group_id: input.data.groupId,
    p_invite_id: input.data.inviteId,
  });
  if (error) return { error: "Не удалось отозвать приглашение." };
  revalidatePath(`/groups/${input.data.groupId}`);
  return { message: "Приглашение отозвано." };
}
