import { calculateBalances, type Balance, type Expense, type Settlement } from "./finance";

export type DetailedExpense = Expense & { id: string; date: string; category: string };
export type DetailedSettlement = Settlement & { id: string; date: string };

export type BalanceEntry =
  | { kind: "expense"; key: string; date: string; category: string; payerId: string; paidMinor: number; shareMinor: number; deltaMinor: number }
  | { kind: "settlement"; key: string; date: string; otherUserId: string; direction: "sent" | "received"; deltaMinor: number };

export type BalanceDetail = Balance & {
  sentMinor: bigint;
  receivedMinor: bigint;
  entries: BalanceEntry[];
};

/** Separate the existing net balance into two exact, human-readable contributions. */
export function balanceContributions(detail: Pick<BalanceDetail, "paidMinor" | "shareMinor" | "sentMinor" | "receivedMinor">) {
  return {
    purchasesMinor: BigInt(detail.paidMinor) - BigInt(detail.shareMinor),
    returnsMinor: detail.sentMinor - detail.receivedMinor,
  };
}

/** Explain each participant's actual ledger balance; suggested transfers are not expense-level debts. */
export function calculateBalanceDetails(
  memberIds: readonly string[],
  expenses: readonly DetailedExpense[],
  settlements: readonly DetailedSettlement[] = [],
): BalanceDetail[] {
  const balances = calculateBalances(memberIds, expenses, settlements);
  const details = balances.map((balance): BalanceDetail => ({
    ...balance, sentMinor: 0n, receivedMinor: 0n, entries: [],
  }));
  const byId = new Map(details.map((detail) => [detail.userId, detail]));

  for (const expense of expenses) {
    const shares = new Map(expense.splits.map((split) => [split.userId, split.amountMinor]));
    const contributors = new Set([expense.payerId, ...shares.keys()]);
    for (const userId of contributors) {
      const paidMinor = userId === expense.payerId ? expense.amountMinor : 0;
      const shareMinor = shares.get(userId) ?? 0;
      byId.get(userId)?.entries.push({
        kind: "expense", key: `expense-${expense.id}`, date: expense.date, category: expense.category,
        payerId: expense.payerId, paidMinor, shareMinor, deltaMinor: paidMinor - shareMinor,
      });
    }
  }

  for (const settlement of settlements) {
    // All participant IDs and amounts have already passed calculateBalances validation.
    const sender = byId.get(settlement.fromUserId);
    const recipient = byId.get(settlement.toUserId);
    if (!sender || !recipient) throw new Error("Unknown settlement member.");
    sender.sentMinor += BigInt(settlement.amountMinor);
    recipient.receivedMinor += BigInt(settlement.amountMinor);
    sender.entries.push({
      kind: "settlement", key: `settlement-${settlement.id}`, date: settlement.date,
      otherUserId: settlement.toUserId, direction: "sent", deltaMinor: settlement.amountMinor,
    });
    recipient.entries.push({
      kind: "settlement", key: `settlement-${settlement.id}`, date: settlement.date,
      otherUserId: settlement.fromUserId, direction: "received", deltaMinor: -settlement.amountMinor,
    });
  }

  for (const detail of details) {
    detail.entries.sort((a, b) => b.date.localeCompare(a.date) || a.key.localeCompare(b.key));
  }
  return details;
}
