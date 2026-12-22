"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { parseRubles } from "@/lib/domain/money";
import type { FormState } from "@/lib/forms";
import { requireUser } from "@/lib/supabase/auth";

const id = z.uuid();
const groupInput = z.object({ groupId: id });
const expenseIdentity = groupInput.extend({ expenseId: id, revision: z.coerce.number().int().positive() });
const expenseFields = groupInput.extend({
  payer: id, category: z.string().trim().min(1).max(80),
  description: z.string().trim().max(500), date: z.iso.date(),
  members: z.array(id).min(1),
});

function failure(code?: string): FormState {
  switch (code) {
    case "40001": return { error: "Расход уже изменён. Обновите страницу перед повтором." };
    case "42501": return { error: "У вас нет права на эту операцию." };
    case "22023":
    case "23503":
    case "23514": return { error: "Проверьте сумму, дату и участников группы." };
    default: return { error: "Не удалось сохранить изменения. Повторите попытку." };
  }
}

export async function saveExpense(_state: FormState, form: FormData): Promise<FormState> {
  const fields = expenseFields.safeParse({ ...Object.fromEntries(form), members: form.getAll("members") });
  const amount = parseRubles(String(form.get("amount") ?? ""));
  if (!fields.success || amount === null) return { error: "Заполните поля, укажите сумму и выберите участников." };
  const { supabase } = await requireUser();
  const { groupId, payer, category, description, date, members } = fields.data;
  const args = {
    p_group_id: groupId, p_payer_id: payer, p_amount_minor: amount,
    p_category: category, p_spent_on: date, p_member_ids: members,
    p_description: description || undefined,
  };
  let response;
  if (form.has("expenseId")) {
    const identity = expenseIdentity.safeParse(Object.fromEntries(form));
    if (!identity.success) return { error: "Расход не найден." };
    response = await supabase.rpc("update_expense", {
      ...args, p_expense_id: identity.data.expenseId, p_revision: identity.data.revision,
    });
  } else {
    response = await supabase.rpc("create_expense", args);
  }
  if (response.error) return failure(response.error.code);
  revalidatePath(`/groups/${groupId}`, "layout");
  redirect(`/groups/${groupId}/expenses?saved=1`);
}

export async function deleteExpense(_state: FormState, form: FormData): Promise<FormState> {
  const input = expenseIdentity.safeParse(Object.fromEntries(form));
  if (!input.success) return { error: "Расход не найден." };
  const { supabase } = await requireUser();
  const { groupId, expenseId, revision } = input.data;
  const { error } = await supabase.rpc("delete_expense", {
    p_group_id: groupId, p_expense_id: expenseId, p_revision: revision,
  });
  if (error) return failure(error.code);
  revalidatePath(`/groups/${groupId}`, "layout");
  redirect(`/groups/${groupId}/expenses?deleted=1`);
}

const settlementFields = groupInput.extend({ requestId: id, from: id, to: id, date: z.iso.date() });

export async function recordSettlement(_state: FormState, form: FormData): Promise<FormState> {
  const input = settlementFields.safeParse(Object.fromEntries(form));
  const amount = parseRubles(String(form.get("amount") ?? ""));
  if (!input.success || amount === null || input.data.from === input.data.to) {
    return { error: "Укажите двух разных участников, сумму и дату возврата." };
  }
  const { groupId, requestId, from, to, date } = input.data;
  const { supabase } = await requireUser();
  const { error } = await supabase.rpc("record_settlement", {
    p_id: requestId, p_group_id: groupId, p_from_user_id: from, p_to_user_id: to,
    p_amount_minor: amount, p_settled_on: date,
  });
  if (error) return failure(error.code);
  revalidatePath(`/groups/${groupId}`, "layout");
  redirect(`/groups/${groupId}/debts?recorded=${requestId}#my-balance`);
}
