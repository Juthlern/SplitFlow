import { expenseDateRelation } from "@/lib/domain/reporting-period";

export function ExpenseDateBadge({ date, today }: { date: string; today: string }) {
  const relation = expenseDateRelation(date, today);
  if (relation === "future") return <p className="mt-1 text-xs font-medium text-amber-800">Будущая дата · уже в общем балансе, пока вне аналитики периода</p>;
  return null;
}
