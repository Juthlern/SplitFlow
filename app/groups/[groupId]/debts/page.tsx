import { randomUUID } from "node:crypto";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { ActionForm } from "@/components/action-form";
import { editRubles, money } from "@/lib/domain/money";
import { getLedger } from "@/lib/supabase/ledger";
import { BalanceBreakdown } from "@/components/balance-breakdown";
import { SettlementQuickForm } from "@/components/settlement-quick-form";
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
  const myBalance = balances.find((detail) => detail.userId === userId)?.netMinor ?? 0;
  const myTransfers = transfers.filter(({ fromUserId, toUserId }) => fromUserId === userId || toUserId === userId);
  const recorded = settlements.find((entry) => entry.id === query.recorded &&
    (entry.from_user_id === userId || entry.to_user_id === userId));
  const recordedPair = recorded && transfers.find(({ fromUserId, toUserId }) =>
    fromUserId === recorded.from_user_id && toUserId === recorded.to_user_id);
  const other = members.find(({ id }) => id !== userId);
  const requestId = randomUUID();
  const { today } = reportingCalendar();

  return (
    <div className="screen">
      <h1 className="screen-title">Задолженности</h1>
      <section id="my-balance" className="panel scroll-mt-4 space-y-3">
      {recorded && <div role="status" className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-950">
        <p className="font-semibold">Возврат учтён: {names.get(recorded.from_user_id)} → {names.get(recorded.to_user_id)} · {money(recorded.amount_minor)}</p>
        <p className="mt-1">{recordedPair ? <>По текущему взаимозачёту осталось вернуть <strong>{money(recordedPair.amountMinor)}</strong> тому же получателю.</> : "После взаимозачёта предложенного возврата в этом направлении нет. Актуальные суммы указаны ниже."}</p>
      </div>}
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h2 className="text-lg font-semibold">Ваш актуальный баланс</h2>
          <strong className={`text-2xl tabular-nums ${myBalance > 0 ? "text-emerald-700" : myBalance < 0 ? "text-amber-800" : "text-slate-900"}`}>{money(Math.abs(myBalance))}</strong>
        </div>
        <p className="text-sm font-medium text-slate-700">{myBalance > 0 ? "Вам осталось получить" : myBalance < 0 ? "Вам осталось вернуть" : "Ваш общий баланс закрыт"}</p>
        {myTransfers.length > 0 && <ul className="divide-y divide-slate-200 rounded-xl bg-slate-50 px-3 text-sm">
          {myTransfers.map(({ fromUserId, toUserId, amountMinor }) => <li key={fromUserId + toUserId} className="flex flex-wrap items-center justify-between gap-2 py-3">
            <span>{fromUserId === userId ? `Вернуть: ${names.get(toUserId)}` : `Получить от: ${names.get(fromUserId)}`}</span>
            <strong className="tabular-nums">{money(amountMinor)}</strong>
            <SettlementQuickForm groupId={groupId} requestId={randomUUID()} fromId={fromUserId} toId={toUserId}
              fromName={names.get(fromUserId) ?? "Участник"} toName={names.get(toUserId) ?? "Участник"}
              amountMinor={amountMinor} today={today} action={recordSettlement} />
          </li>)}
        </ul>}
        <p className="text-sm text-slate-500">Баланс учитывает покупки и записанные возвраты. Нажмите «Учесть возврат», чтобы открыть форму записи. Подробности — ниже.</p>
      </section>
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
                <BalanceBreakdown detail={detail} names={names} groupId={groupId} />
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
                    <span className="font-semibold tabular-nums">Осталось вернуть: {money(amountMinor)}</span>
                  </div>
                  {(fromUserId === userId || toUserId === userId) && (
                    <div className="flex flex-wrap gap-x-4 gap-y-1">
                      <SettlementQuickForm groupId={groupId} requestId={randomUUID()} fromId={fromUserId} toId={toUserId}
                        fromName={names.get(fromUserId) ?? "Участник"} toName={names.get(toUserId) ?? "Участник"}
                        amountMinor={amountMinor} today={today} action={recordSettlement} />
                      {toUserId === userId && <Link className="button-secondary"
                        href={`/groups/${groupId}/insights?debtorId=${fromUserId}#reminder`}>Подготовить AI-напоминание</Link>}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
      <section id="return" className="panel max-w-3xl scroll-mt-4">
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
                <label>Сумма, ₽{suggested && <span className="block text-xs font-normal text-slate-600">Предложено вернуть {money(suggested.amountMinor)}. Можно указать частичную сумму.</span>}<input name="amount" required inputMode="decimal" placeholder="0,00"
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
