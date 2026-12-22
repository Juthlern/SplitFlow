import { Suspense } from "react";
import Link from "next/link";
import { Plus } from "lucide-react";
import { getLedger, groupBalances } from "@/lib/supabase/ledger";
import { money } from "@/lib/domain/money";
import { SpendingChart } from "@/components/spending-chart";
import { BudgetPanel } from "@/components/budget-panel";

export default async function OverviewPage({ params, searchParams }: {
  params: Promise<{ groupId: string }>;
  searchParams: Promise<{ month?: string; budgetSaved?: string }>;
}) {
  const { groupId } = await params;
  const { month, budgetSaved } = await searchParams;
  const ledger = await getLedger(groupId);
  const balances = groupBalances(ledger);
  const base = `/groups/${groupId}`;
  const total = ledger.expenses.reduce((sum, expense) => sum + BigInt(expense.amount_minor), 0n);
  const myBalance = balances.find(({ userId }) => userId === ledger.userId)?.netMinor ?? 0;
  const cards = [
    { title: "Расходы группы", value: money(total), detail: "За всё время" },
    { title: "Ваш баланс", value: money(myBalance), detail: myBalance > 0 ? "Вам должны" : myBalance < 0 ? "Вы должны" : "Расчёты закрыты" },
    { title: "Участники", value: String(ledger.members.length), detail: "В этой группе" },
  ];

  return (
    <div className="screen">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div><p className="eyebrow mb-2">Обзор группы</p><h1 className="screen-title">{ledger.group.name}</h1></div>
        <Link className="button gap-2" href={base + "/expenses/new"}><Plus size={18} aria-hidden /> Добавить расход</Link>
      </header>
      <div className="grid gap-3 md:grid-cols-3">
        {cards.map(({ title, value, detail }, index) => index === 1 ? (
          <Link key={title} href={base + "/debts#my-balance"} className="panel block transition hover:border-indigo-300 hover:shadow-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600">
            <h2 className="text-sm font-medium">{title}</h2>
            <p className={`mt-3 break-words text-2xl font-semibold tabular-nums sm:text-3xl ${myBalance < 0 ? "text-amber-800" : myBalance > 0 ? "text-emerald-700" : "text-slate-900"}`}>{money(Math.abs(myBalance))}</p>
            <p className="mt-1 text-sm text-slate-600">{detail}</p>
            <span className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-indigo-700">Кто кому должен <span aria-hidden>→</span></span>
          </Link>
        ) : (
          <section key={title} className={index === 0 ? "panel border-indigo-700 bg-indigo-700 text-white shadow-lg shadow-indigo-900/15" : "panel"}>
            <h2 className="text-sm font-medium">{title}</h2>
            <p className="mt-3 break-words text-2xl font-semibold tabular-nums sm:text-3xl">{value}</p>
            <p className={`mt-1 text-sm ${index === 0 ? "text-indigo-100" : "text-slate-600"}`}>{detail}</p>
          </section>
        ))}
      </div>
      <Suspense fallback={<p role="status" className="panel text-sm text-slate-600">Загружаем бюджет и аналитику…</p>}>
        <BudgetPanel groupId={groupId} selectedMonth={month} saved={budgetSaved === "1"} ledger={ledger} />
      </Suspense>
      <div className="grid gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <SpendingChart groupId={groupId} rows={balances.map(({ userId, paidMinor }) => ({
          id: userId, name: ledger.names.get(userId) ?? "Участник", paid: paidMinor,
        }))} />
        <section className="panel">
          <h2 className="text-lg font-semibold">Участники</h2>
          <ul className="mt-2 divide-y divide-slate-100">
            {ledger.members.map((member) => (
              <li key={member.id} className="flex flex-wrap justify-between gap-x-2 py-2 text-sm">
                <span className="min-w-0 break-words">{member.name}</span>
                {member.id === ledger.userId && <span className="text-slate-600">Вы</span>}
              </li>
            ))}
          </ul>
        </section>
      </div>
      <section className="panel">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">Последние расходы</h2>
          <Link className="button-secondary" href={base + "/expenses"}>Все расходы</Link>
        </div>
        {ledger.expenses.length === 0 ? <p className="mt-4 text-sm text-slate-600">Расходов пока нет.</p> : (
          <ul className="mt-2 divide-y divide-slate-100">
            {ledger.expenses.slice(0, 5).map((expense) => (
              <li key={expense.id} className="flex flex-wrap justify-between gap-2 py-3 text-sm">
                <div className="min-w-0"><p className="break-words font-medium">{expense.category}</p>
                  <p className="break-words text-slate-600">{ledger.names.get(expense.payer_id)} · {expense.spent_on}</p></div>
                <span className="font-semibold tabular-nums">{money(expense.amount_minor)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
