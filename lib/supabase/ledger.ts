import { cache } from "react";
import { notFound } from "next/navigation";
import { z } from "zod";
import { requireUser } from "./auth";
import type { createClient } from "./server";
import { calculateBalances, suggestSettlements } from "@/lib/domain/finance";

const uuid = z.uuid();
const minor = z.number().int().nonnegative();
const ledgerSchema = z.object({
  members: z.array(z.object({ id: uuid, name: z.string() })),
  expenses: z.array(z.object({
    id: uuid, payer_id: uuid, created_by: uuid, amount_minor: minor, revision: z.number().int().positive(),
    category: z.string(), description: z.string().nullable(), spent_on: z.iso.date(),
    splits: z.array(z.object({ userId: uuid, amountMinor: minor })),
  })),
  settlements: z.array(z.object({
    id: uuid, from_user_id: uuid, to_user_id: uuid, amount_minor: minor, settled_on: z.iso.date(),
  })),
});

export type GroupLedger = z.infer<typeof ledgerSchema>;

export const getGroup = cache(async (groupId: string) => {
  if (!uuid.safeParse(groupId).success) notFound();
  const { supabase, userId } = await requireUser();
  const { data: group, error } = await supabase.from("groups")
    .select("id, name, owner_id").eq("id", groupId).maybeSingle();
  if (error) throw new Error("Cannot load group.");
  if (!group) notFound();
  return { supabase, group, userId };
});

export async function getLedger(groupId: string) {
  const { supabase, group, userId } = await getGroup(groupId);
  const ledger = await readGroupLedger(supabase, groupId);
  if (!ledger) notFound();
  const names = new Map(ledger.members.map(({ id, name }) => [id, name]));
  return { ...ledger, names, group, userId };
}

export async function readGroupLedger(supabase: Awaited<ReturnType<typeof createClient>>, groupId: string) {
  const { data, error } = await supabase.rpc("group_ledger", { p_group_id: groupId });
  if (error) throw new Error("Cannot load ledger.");
  return data === null ? null : ledgerSchema.parse(data);
}

export function groupBalances(ledger: GroupLedger) {
  return calculateBalances(
    ledger.members.map(({ id }) => id),
    ledger.expenses.map(({ payer_id, amount_minor, splits }) => ({
      payerId: payer_id, amountMinor: amount_minor, splits,
    })),
    ledger.settlements.map(({ from_user_id, to_user_id, amount_minor }) => ({
      fromUserId: from_user_id, toUserId: to_user_id, amountMinor: amount_minor,
    })),
  );
}

export function groupDebts(ledger: GroupLedger) {
  const balances = groupBalances(ledger);
  return { balances, transfers: suggestSettlements(balances) };
}
