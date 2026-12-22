import { ChevronDown } from "lucide-react";
import { ActionForm } from "@/components/action-form";
import { editRubles, money } from "@/lib/domain/money";
import type { FormState } from "@/lib/forms";

export function SettlementQuickForm({ groupId, requestId, fromId, toId, fromName, toName, amountMinor, today, action }: {
  groupId: string;
  requestId: string;
  fromId: string;
  toId: string;
  fromName: string;
  toName: string;
  amountMinor: number;
  today: string;
  action: (state: FormState, data: FormData) => Promise<FormState>;
}) {
  return (
    <details className="group min-w-0 w-full">
      <summary className="disclosure-button min-h-11 w-full sm:w-auto">
        Учесть возврат <ChevronDown size={16} aria-hidden className="transition group-open:rotate-180" />
      </summary>
      <div className="mt-3 space-y-3 rounded-xl border border-slate-200 bg-white p-3">
        <p className="text-sm font-semibold text-slate-900">{fromName} → {toName}</p>
        <p className="text-sm text-slate-600">Осталось вернуть {money(amountMinor)}. Укажите уже переданную сумму — можно частично.</p>
        <ActionForm key={requestId} action={action} submit="Записать возврат">
          <input type="hidden" name="groupId" value={groupId} />
          <input type="hidden" name="requestId" value={requestId} />
          <input type="hidden" name="from" value={fromId} />
          <input type="hidden" name="to" value={toId} />
          <div className="grid min-w-0 gap-3 sm:grid-cols-2">
            <label className="min-w-0">Сумма, ₽<input name="amount" required inputMode="decimal" maxLength={19} defaultValue={editRubles(amountMinor)} /></label>
            <label className="min-w-0">Дата<input type="date" name="date" required defaultValue={today} /></label>
          </div>
          <p className="text-xs text-slate-500">SplitFlow записывает факт возврата, но не переводит деньги.</p>
        </ActionForm>
      </div>
    </details>
  );
}
