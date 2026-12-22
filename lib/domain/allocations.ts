import { splitEqually, type ExpenseSplit } from "./finance";

export type SplitMode = "equal" | "percentage" | "exact";

// Decimal input (rubles or percentages) converted to integer hundredths; zero is valid.
export function parseHundredths(input: string): number | null {
  const match = /^(\d{1,16})(?:[,.](\d{1,2}))?$/.exec(input.trim());
  if (!match) return null;
  const amount = BigInt(match[1]) * 100n + BigInt((match[2] ?? "").padEnd(2, "0"));
  return amount <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(amount) : null;
}

/** Compute all allocations in integer kopecks, with largest-remainder rounding for percentages. */
export function allocateExpense(
  amount: number, members: readonly string[], mode: SplitMode, values: ReadonlyMap<string, string>,
): ExpenseSplit[] | null {
  if (!Number.isSafeInteger(amount) || amount <= 0 || !members.length ||
      new Set(members).size !== members.length || members.some((id) => !id || id.trim() !== id)) return null;
  if (mode === "equal") return splitEqually(amount, members);
  const rows = [...members].sort().map((userId) => ({ userId, value: parseHundredths(values.get(userId) ?? "") }));
  if (rows.some(({ value }) => value === null)) return null;
  const total = rows.reduce((sum, { value }) => sum + BigInt(value!), 0n);
  if (mode === "exact") {
    return total === BigInt(amount) ? rows.map(({ userId, value }) => ({ userId, amountMinor: value! })) : null;
  }
  if (mode !== "percentage" || total !== 10_000n) return null;
  const weighted = rows.map(({ userId, value }) => {
    const numerator = BigInt(amount) * BigInt(value!);
    return { userId, amount: numerator / 10_000n, remainder: numerator % 10_000n };
  });
  const leftover = BigInt(amount) - weighted.reduce((sum, row) => sum + row.amount, 0n);
  const ranked = [...weighted].sort((a, b) => a.remainder === b.remainder
    ? a.userId < b.userId ? -1 : a.userId > b.userId ? 1 : 0 : a.remainder > b.remainder ? -1 : 1);
  for (let i = 0; i < Number(leftover); i++) ranked[i].amount += 1n;
  return weighted.map(({ userId, amount }) => ({ userId, amountMinor: Number(amount) }));
}

export function initialSplitMode(amount: number, splits: readonly ExpenseSplit[]): SplitMode {
  const equal = splitEqually(amount, splits.map(({ userId }) => userId));
  const saved = new Map(splits.map(({ userId, amountMinor }) => [userId, amountMinor]));
  return equal.every(({ userId, amountMinor }) => saved.get(userId) === amountMinor) ? "equal" : "exact";
}
