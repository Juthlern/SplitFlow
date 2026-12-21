import { randomUUID } from "node:crypto";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { ActionForm } from "@/components/action-form";
import { editRubles, money } from "@/lib/domain/money";
import { getLedger } from "@/lib/supabase/ledger";
import { BalanceBreakdown } from "@/components/balance-breakdown";
import { calculateBalanceDetails } from "@/lib/domain/balance-details";
import { suggestSettlements } from "@/lib/domain/finance";
import { reportingCalendar } from "@/lib/reporting-calendar";
import { recordSettlement } from "../../finance-actions";

export default async function DebtsPage({ params, searchParams }: {
  params: Promise<{ groupId: string }>;
  searchParams: Promise<{ from?: string; to?: string; recorded?: string }>;
}) {
  const { groupId } = await params;
  const query = await searchParams;
  const ledger = await getLedger(groupId);
  const balances = calculateBalanceDetails(
    ledger.members.map(({ id }) => id),
    ledger.expenses.map(({ id, payer_id, amount_minor, splits, category, spent_on }) => ({
      id, payerId: payer_id, amountMinor: amount_minor, splits, category, date: spent_on,
    })),
    ledger.settlements.map(({ id, from_user_id, to_user_id, amount_minor, settled_on }) => ({
      id, fromUserId: from_user_id, toUserId: to_user_id, amountMinor: amount_minor, date: settled_on,
    })),
  );
  const transfers = suggestSettlements(balances);
  const { names, userId, members, settlements } = ledger;
  const suggested = transfers.find(({ fromUserId, toUserId }) =>
    fromUserId === query.from && toUserId === query.to && (fromUserId === userId || toUserId === userId),
  );
  const other = members.find(({ id }) => id !== userId);
  const requestId = randomUUID();
  const { today } = reportingCalendar();

  return (
    <div className="screen">
      <h1 className="screen-title">Задолженности</h1>
      {query.recorded && <p role="status" className="rounded-lg bg-indigo-50 p-3 text-sm text-indigo-900">Возврат записан. Балансы обновлены.</p>}
      <div className="grid gap-4 xl:grid-cols-2">
        <section className="panel">
          <h2 className="text-lg font-semibold">Балансы участников</h2>
          <ul className="mt-2 divide-y divide-slate-100">
            {balances.map((detail) => (
              <li key={detail.userId} className="py-3 text-sm">
                <div className="flex flex-wrap justify-between gap-x-3 gap-y-1">
                  <span className="min-w-0 break-words">{names.get(detail.userId)}{detail.userId === userId ? " (вы)" : ""}</span>
                  <span className="font-medium tabular-nums">{detail.netMinor > 0 ? "К получению" : detail.netMinor < 0 ? "К возврату" : "Баланс"} · {money(Math.abs(detail.netMinor))}</span>
                </div>
                <BalanceBreakdown detail={detail} names={names} />
              </li>
            ))}
          </ul>
        </section>
        <section className="panel">
          <h2 className="text-lg font-semibold">Кто кому должен</h2>
          <p className="mt-1 text-sm text-slate-600">Предложенные возвраты учитывают общий баланс группы и взаимозачёт, а не долг по отдельной покупке.</p>
          {transfers.length === 0 ? <p className="mt-3 text-sm text-slate-600">Задолженностей нет.</p> : (
            <ul className="mt-2 divide-y divide-slate-100">
              {transfers.map(({ fromUserId, toUserId, amountMinor }) => (
                <li key={fromUserId + toUserId} className="space-y-1 py-3 text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="min-w-0 break-words">{names.get(fromUserId)}</span>
                    <ArrowRight size={15} aria-label="возвращает" />
                    <span className="min-w-0 break-words">{names.get(toUserId)}</span>
                    <span className="font-semibold tabular-nums">{money(amountMinor)}</span>
                  </div>
                  {(fromUserId === userId || toUserId === userId) && (
                    <div className="flex flex-wrap gap-x-4 gap-y-1">
                      <Link className="text-indigo-700 underline"
                        href={`/groups/${groupId}/debts?from=${fromUserId}&to=${toUserId}#return`}>Учесть этот возврат</Link>
                      {toUserId === userId && <Link className="font-medium text-indigo-700 underline"
                        href={`/groups/${groupId}/insights?debtorId=${fromUserId}#reminder`}>Подготовить AI-напоминание</Link>}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
      <section id="return" className="panel max-w-3xl">
        <h2 className="text-lg font-semibold">Записать возврат</h2>
        {other ? (
          <>
            <p className="mb-4 mt-2 text-sm text-slate-600">Укажите участников и сумму уже совершённого возврата. Запись обновит балансы группы.</p>
            <ActionForm key={requestId} action={recordSettlement} submit="Записать возврат">
              <input type="hidden" name="groupId" value={groupId} />
              <input type="hidden" name="requestId" value={requestId} />
              <div className="grid gap-4 sm:grid-cols-2">
                <label>Кто вернул<select name="from" defaultValue={suggested?.fromUserId ?? userId}>
                  {members.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
                </select></label>
                <label>Кому вернули<select name="to" defaultValue={suggested?.toUserId ?? other.id}>
                  {members.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
                </select></label>
                <label>Сумма, ₽<input name="amount" required inputMode="decimal" placeholder="0,00"
                  defaultValue={suggested ? editRubles(suggested.amountMinor) : ""} maxLength={19} /></label>
                <label>Дата<input type="date" name="date" defaultValue={today} required /></label>
              </div>
            </ActionForm>
          </>
        ) : <p className="mt-2 text-sm text-slate-600">Для возврата нужны два участника.</p>}
      </section>
      <section className="panel">
        <h2 className="text-lg font-semibold">История возвратов</h2>
        {settlements.length === 0 ? <p className="mt-3 text-sm text-slate-600">Возвратов пока нет.</p> : (
          <ul className="mt-2 divide-y divide-slate-100">
            {settlements.map((entry) => (
              <li key={entry.id} className="flex flex-wrap justify-between gap-2 py-3 text-sm">
                <span className="min-w-0 break-words">{entry.settled_on} · {names.get(entry.from_user_id)} → {names.get(entry.to_user_id)}</span>
                <span className="font-semibold tabular-nums">{money(entry.amount_minor)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
