"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { isMonth } from "@/lib/domain/analytics";
import { parseRubles } from "@/lib/domain/money";
import type { FormState } from "@/lib/forms";
import { requireUser } from "@/lib/supabase/auth";

const budgetFields = z.object({ groupId: z.uuid(), month: z.string().refine(isMonth) });

export async function saveBudget(_state: FormState, form: FormData): Promise<FormState> {
  const parsed = budgetFields.safeParse(Object.fromEntries(form));
  const amount = parseRubles(String(form.get("amount") ?? ""));
  if (!parsed.success || amount === null) return { error: "Укажите месяц и положительный лимит в рублях и копейках." };

  const { groupId, month } = parsed.data;
  const { supabase } = await requireUser();
  const { error } = await supabase.rpc("set_budget", {
    p_group_id: groupId, p_month: `${month}-01`, p_limit_minor: amount,
  });
  if (error?.code === "42501") return { error: "Бюджет меняет только владелец группы." };
  if (error) return { error: "Не удалось сохранить бюджет. Повторите попытку." };

  const path = `/groups/${groupId}`;
  revalidatePath(path);
  redirect(`${path}?month=${month}&budgetSaved=1#budget`);
}
