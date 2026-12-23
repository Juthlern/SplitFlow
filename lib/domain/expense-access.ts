/** Call only with expenses read through the authenticated, RLS-scoped group ledger. */
export function expenseEditAccess<T extends { id: string; created_by: string }>(expenses: readonly T[], id: string, userId: string):
  { kind: "missing" } | { kind: "forbidden" } | { kind: "allowed"; expense: T } {
  const expense = expenses.find((entry) => entry.id === id);
  if (!expense) return { kind: "missing" };
  if (expense.created_by !== userId) return { kind: "forbidden" };
  return { kind: "allowed", expense };
}
