import "server-only";

import { analyzeMonth } from "@/lib/domain/analytics";
import type { GroupLedger } from "./ledger";

export function analyzeLedger(ledger: GroupLedger, month: string, today: string, limitMinor: number | null) {
  return analyzeMonth(ledger.expenses.map((expense) => ({
    kind: "expense", date: expense.spent_on, amountMinor: expense.amount_minor,
    category: expense.category, payerId: expense.payer_id,
  })), month, today, limitMinor);
}
