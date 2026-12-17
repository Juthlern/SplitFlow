import Link from "next/link";
import { Plus } from "lucide-react";
import { getLedger } from "@/lib/supabase/ledger";
import { money } from "@/lib/domain/money";

export default async function ExpensesPage({ params, searchParams }: {
  params: Promise<{ groupId: string }>;
  searchParams: Promise<{ saved?: string; deleted?: string }>;
}) {
  const { groupId } = await params;
  const { expenses, names, userId } = await getLedger(groupId);
  const status = await searchParams;
  const base = `/groups/${groupId}/expenses`;
  return (
    <div className="screen">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="screen-title">Расходы</h1>
        <Link className="button gap-2" href={base + "/new"}><Plus size={18} aria-hidden /> Добавить расход</Link>
      </header>
      {(status.saved || status.deleted) && <p role="status" className="rounded-lg bg-indigo-50 p-3 text-sm text-indigo-900">{status.deleted ? "Расход удалён." : "Расход сохранён."}</p>}
      {expenses.length === 0 ? <p className="panel text-slate-600">Расходов пока нет. Добавьте первый расход группы.</p> : (
        <ul className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white">
          {expenses.map((expense) => (
            <li key={expense.id} className="space-y-2 p-4 sm:p-5">
              <div className="flex flex-wrap justify-between gap-x-4 gap-y-2">
                <div className="min-w-0"><h2 className="break-words font-semibold">{expense.category}</h2>
                  <p className="break-words text-sm text-slate-600">{expense.spent_on} · Оплатил: {names.get(expense.payer_id)}</p>
                </div>
                <span className="font-semibold tabular-nums">{money(expense.amount_minor)}</span>
              </div>
              {expense.description && <p className="whitespace-pre-wrap break-words text-sm text-slate-700">{expense.description}</p>}
              <div className="flex flex-wrap justify-between gap-3 text-sm">
                <details className="min-w-0">
                  <summary className="cursor-pointer text-indigo-700">Доли участников</summary>
                  <ul className="mt-2 space-y-1">
                    {expense.splits.map((split) => <li key={split.userId} className="break-words">{names.get(split.userId)} · {money(split.amountMinor)}</li>)}
                  </ul>
                </details>
                {expense.created_by === userId && <Link className="text-indigo-700 underline" href={`${base}/${expense.id}/edit`}>Редактировать</Link>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
