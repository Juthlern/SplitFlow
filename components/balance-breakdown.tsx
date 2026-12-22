import Link from "next/link";
import { balanceContributions, type BalanceDetail } from "@/lib/domain/balance-details";
import { money } from "@/lib/domain/money";

function absolute(value: bigint) {
  return value < 0n ? -value : value;
}

function amountRow(label: string, value: bigint | number) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-3">
      <dt className="text-slate-600">{label}</dt>
      <dd className="font-medium tabular-nums">{money(value)}</dd>
    </div>
  );
}

export function BalanceBreakdown({ detail, names, groupId }: {
  detail: BalanceDetail;
  names: ReadonlyMap<string, string>;
  groupId: string;
}) {
  const { purchasesMinor, returnsMinor } = balanceContributions(detail);
  const overall = BigInt(detail.netMinor);
  const color = overall > 0n ? "text-emerald-800" : overall < 0n ? "text-amber-900" : "text-slate-900";
  return (
    <details className="mt-2 rounded-xl border border-slate-200 bg-slate-50 text-sm">
      <summary className="cursor-pointer rounded-xl px-3 py-2 font-medium text-indigo-700 focus-visible:outline focus-visible:outline-indigo-600">
        Как получился баланс
      </summary>
      <div className="space-y-3 px-3 pb-3">
        <div className="grid min-w-0 gap-2 sm:grid-cols-2">
          <section className="space-y-2 rounded-xl bg-white p-3">
            <h3 className="font-semibold">Покупки</h3>
            <dl className="space-y-1">
              {amountRow("Оплачено участником", detail.paidMinor)}
              {amountRow("Его доля расходов", detail.shareMinor)}
            </dl>
            <p className="border-t border-slate-100 pt-2 text-sm text-slate-700">
              {purchasesMinor > 0n ? "Оплатил(а) сверх своей доли: " : purchasesMinor < 0n ? "Не оплачено из своей доли: " : "Своя доля полностью оплачена."}
              {purchasesMinor !== 0n && <strong>{money(absolute(purchasesMinor))}</strong>}
            </p>
          </section>
          <section className="space-y-2 rounded-xl bg-white p-3">
            <h3 className="font-semibold">Записанные возвраты</h3>
            <dl className="space-y-1">
              {amountRow("Вернул(а) другим", detail.sentMinor)}
              {amountRow("Получил(а) от других", detail.receivedMinor)}
            </dl>
            <p className="border-t border-slate-100 pt-2 text-sm text-slate-700">
              {returnsMinor > 0n ? "Отправлено больше, чем получено: " : returnsMinor < 0n ? "Получено больше, чем отправлено: " : "Отправлено и получено поровну."}
              {returnsMinor !== 0n && <strong>{money(absolute(returnsMinor))}</strong>}
            </p>
          </section>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="font-semibold">{overall > 0n ? "Участнику осталось получить" : overall < 0n ? "Участнику осталось вернуть" : "Баланс закрыт"}</p>
            <strong className={`text-lg tabular-nums ${color}`}>{money(absolute(overall))}</strong>
          </div>
          <p className="mt-1 text-xs text-slate-600">Оплата сверх своей доли и деньги, отправленные другим, увеличивают баланс; собственная доля и полученные возвраты уменьшают его. Если возвратов больше, чем нужно, направление долга может измениться.</p>
        </div>
        {detail.entries.length === 0 ? <p className="text-slate-600">Записей пока нет.</p> : (
          <section>
            <h3 className="font-semibold text-slate-800">История покупок и возвратов</h3>
            <ul className="mt-1 divide-y divide-slate-200" aria-label="Расходы и возвраты участника">
              {detail.entries.map((entry) => (
                <li key={entry.key} className="flex flex-wrap items-start justify-between gap-2 py-2">
                  <div className="min-w-0 flex-1 break-words">
                    <p className="font-medium">{entry.kind === "expense" ? <Link className="font-semibold text-indigo-700 hover:underline" href={`/groups/${groupId}/expenses#${entry.key}`}>{entry.category} ↗</Link> :
                      entry.direction === "sent" ? `Отправлено: ${names.get(entry.otherUserId)}` : `Получено от: ${names.get(entry.otherUserId)}`}</p>
                    <p className="text-xs text-slate-600">{entry.date}{entry.kind === "expense" &&
                      ` · Плательщик: ${names.get(entry.payerId)} · Оплачено участником: ${money(entry.paidMinor)} · Его доля: ${money(entry.shareMinor)}`}</p>
                  </div>
                  <span className="text-right font-medium tabular-nums">{entry.kind === "settlement" ? money(Math.abs(entry.deltaMinor)) : entry.deltaMinor === 0 ? "Без долга" : <>
                    <span className="block text-xs font-normal text-slate-600">{entry.deltaMinor > 0 ? "К получению" : "К возврату"}</span>
                    {money(Math.abs(entry.deltaMinor))}
                  </>}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </details>
  );
}
