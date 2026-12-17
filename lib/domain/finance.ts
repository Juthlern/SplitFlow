export type MoneyMinor = number;

export type ExpenseSplit = {
  userId: string;
  amountMinor: MoneyMinor;
};

export type Expense = {
  payerId: string;
  amountMinor: MoneyMinor;
  splits: readonly ExpenseSplit[];
};

export type Balance = {
  userId: string;
  paidMinor: MoneyMinor;
  shareMinor: MoneyMinor;
  netMinor: MoneyMinor;
};

export type TransferSuggestion = {
  fromUserId: string;
  toUserId: string;
  amountMinor: MoneyMinor;
};

export type Settlement = TransferSuggestion;

type BalanceTotals = {
  paidMinor: bigint;
  shareMinor: bigint;
  settlementNetMinor: bigint;
};

function assertUniqueUserId(userId: string, seen: Set<string>): void {
  if (typeof userId !== "string" || !userId || userId.trim() !== userId) {
    throw new Error("User ID must be a non-empty string without surrounding whitespace.");
  }
  if (seen.has(userId)) {
    throw new Error(`Duplicate user ID: ${userId}.`);
  }
  seen.add(userId);
}

function sortedUserIds(userIds: readonly string[]): string[] {
  const seen = new Set<string>();
  for (const userId of userIds) {
    assertUniqueUserId(userId, seen);
  }
  return [...seen].sort();
}

function assertAmount(amountMinor: number, minimum: 0 | 1): void {
  if (!Number.isSafeInteger(amountMinor) || amountMinor < minimum) {
    throw new RangeError(`Amount must be a safe integer in kopecks, at least ${minimum}.`);
  }
}

function toMoneyMinor(value: bigint): MoneyMinor {
  const amount = Number(value);
  if (!Number.isSafeInteger(amount)) {
    throw new RangeError("Balance exceeds the safe integer range in kopecks.");
  }
  return amount;
}

function getMember(totals: Map<string, BalanceTotals>, userId: string): BalanceTotals {
  const member = totals.get(userId);
  if (!member) {
    throw new Error(`Unknown group member: ${userId}.`);
  }
  return member;
}

export function splitEqually(
  amountMinor: MoneyMinor,
  memberIds: readonly string[],
): ExpenseSplit[] {
  assertAmount(amountMinor, 1);
  const sortedIds = sortedUserIds(memberIds);
  if (sortedIds.length === 0) {
    throw new Error("An expense needs at least one participant.");
  }

  const remainder = amountMinor % sortedIds.length;
  const share = (amountMinor - remainder) / sortedIds.length;

  return sortedIds.map((userId, index) => ({
    userId,
    amountMinor: share + (index < remainder ? 1 : 0),
  }));
}

export function calculateBalances(
  memberIds: readonly string[],
  expenses: readonly Expense[],
  settlements: readonly Settlement[] = [],
): Balance[] {
  const totals = new Map<string, BalanceTotals>();
  for (const userId of sortedUserIds(memberIds)) {
    totals.set(userId, { paidMinor: 0n, shareMinor: 0n, settlementNetMinor: 0n });
  }

  for (const expense of expenses) {
    assertAmount(expense.amountMinor, 1);
    const paidMinor = BigInt(expense.amountMinor);
    getMember(totals, expense.payerId).paidMinor += paidMinor;

    const seen = new Set<string>();
    let allocatedMinor = 0n;
    for (const split of expense.splits) {
      assertUniqueUserId(split.userId, seen);
      assertAmount(split.amountMinor, 0);
      const shareMinor = BigInt(split.amountMinor);
      getMember(totals, split.userId).shareMinor += shareMinor;
      allocatedMinor += shareMinor;
    }

    if (allocatedMinor !== paidMinor) {
      throw new Error("Expense splits must sum to the expense amount.");
    }
  }

  for (const settlement of settlements) {
    assertAmount(settlement.amountMinor, 1);
    if (settlement.fromUserId === settlement.toUserId) {
      throw new Error("Settlement sender and recipient must be different members.");
    }
    const amountMinor = BigInt(settlement.amountMinor);
    getMember(totals, settlement.fromUserId).settlementNetMinor += amountMinor;
    getMember(totals, settlement.toUserId).settlementNetMinor -= amountMinor;
  }

  return Array.from(totals, ([userId, total]) => ({
    userId,
    paidMinor: toMoneyMinor(total.paidMinor),
    shareMinor: toMoneyMinor(total.shareMinor),
    netMinor: toMoneyMinor(total.paidMinor - total.shareMinor + total.settlementNetMinor),
  }));
}

export function suggestSettlements(
  balances: readonly Pick<Balance, "userId" | "netMinor">[],
): TransferSuggestion[] {
  const seen = new Set<string>();
  let netTotal = 0n;
  for (const { userId, netMinor } of balances) {
    assertUniqueUserId(userId, seen);
    if (!Number.isSafeInteger(netMinor)) {
      throw new RangeError("Net balance must be a safe integer in kopecks.");
    }
    netTotal += BigInt(netMinor);
  }
  if (netTotal !== 0n) {
    throw new Error("Group net balances must sum to zero.");
  }

  const sorted = [...balances].sort((a, b) => {
    if (a.userId === b.userId) return 0;
    return a.userId < b.userId ? -1 : 1;
  });
  const debtors = sorted
    .filter(({ netMinor }) => netMinor < 0)
    .map(({ userId, netMinor }) => ({ userId, remaining: -netMinor }));
  const creditors = sorted
    .filter(({ netMinor }) => netMinor > 0)
    .map(({ userId, netMinor }) => ({ userId, remaining: netMinor }));

  const transfers: TransferSuggestion[] = [];
  let debtorIndex = 0;
  let creditorIndex = 0;
  while (debtorIndex < debtors.length && creditorIndex < creditors.length) {
    const debtor = debtors[debtorIndex];
    const creditor = creditors[creditorIndex];
    const amountMinor = Math.min(debtor.remaining, creditor.remaining);
    transfers.push({ fromUserId: debtor.userId, toUserId: creditor.userId, amountMinor });

    debtor.remaining -= amountMinor;
    creditor.remaining -= amountMinor;
    if (debtor.remaining === 0) debtorIndex++;
    if (creditor.remaining === 0) creditorIndex++;
  }

  return transfers;
}
