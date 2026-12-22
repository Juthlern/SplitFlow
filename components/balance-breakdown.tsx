import Link from "next/link";
import type { BalanceDetail } from "@/lib/domain/balance-details";
import { money } from "@/lib/domain/money";

function signedMoney(value: number | bigint) {
  return `${value > 0 ? "+" : ""}${money(value)}`;
}

export function BalanceBreakdown({ detail, names, groupId }: {
  detail: BalanceDetail;
  names: ReadonlyMap<string, string>;
  groupId: string;
}) {
  return (
    <details className="mt-2 rounded-xl border border-slate-200 bg-slate-50 text-sm">
      <summary className="cursor-pointer rounded-xl px-3 py-2 font-medium text-indigo-700 focus-visible:outline focus-visible:outline-indigo-600">
        Расшифровка баланса
      </summary>
      <div className="space-y-3 px-3 pb-3">
        <dl className="grid gap-1 border-b border-slate-200 pb-2">
          {([
            ["Оплатил(а) расходы", detail.paidMinor],
            ["Собственная доля", -detail.shareMinor],
            ["Вернул(а) другим", detail.sentMinor],
            ["Получил(а) возвраты", -detail.receivedMinor],
          ] as const).map(([label, amount]) => (
            <div key={label} className="flex flex-wrap justify-between gap-x-3">
              <dt className="text-slate-600">{label}</dt>
              <dd className="tabular-nums">{signedMoney(amount)}</dd>
            </div>
          ))}
          <div className="flex flex-wrap justify-between gap-x-3 pt-1 font-semibold">
            <dt>Итого</dt><dd className="tabular-nums">{signedMoney(detail.netMinor)}</dd>
          </div>
        </dl>
        {detail.entries.length === 0 ? <p className="text-slate-600">Записей пока нет.</p> : (
          <ul className="divide-y divide-slate-200" aria-label="Расходы и возвраты участника">
            {detail.entries.map((entry) => (
              <li key={entry.key} className="flex flex-wrap items-start justify-between gap-2 py-2">
                <div className="min-w-0 flex-1 break-words">
                  <p className="font-medium">{entry.kind === "expense" ? <Link className="font-semibold text-indigo-700 hover:underline" href={`/groups/${groupId}/expenses#${entry.key}`}>{entry.category} ↗</Link> :
                    entry.direction === "sent" ? `Возврат участнику ${names.get(entry.otherUserId)}` : `Возврат от ${names.get(entry.otherUserId)}`}</p>
                  <p className="text-xs text-slate-600">{entry.date}{entry.kind === "expense" &&
                    ` · Плательщик: ${names.get(entry.payerId)} · Оплачено: ${money(entry.paidMinor)} · Доля: ${money(entry.shareMinor)}`}</p>
                </div>
                <span className="font-medium tabular-nums">{signedMoney(entry.deltaMinor)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </details>
  );
}
