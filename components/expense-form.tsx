"use client";

import { useState } from "react";
import { ActionForm } from "./action-form";
import { saveExpense } from "@/app/groups/finance-actions";
import { splitEqually } from "@/lib/domain/finance";
import { expenseDateRelation } from "@/lib/domain/reporting-period";
import { editRubles, money, parseRubles } from "@/lib/domain/money";
import type { GroupLedger } from "@/lib/supabase/ledger";

const expenseCategories = ["Продукты", "Транспорт", "Кафе", "Жильё", "Развлечения", "Здоровье", "Связь", "Другое"] as const;

export function ExpenseForm({ groupId, members, userId, expense, today }: {
  groupId: string;
  members: GroupLedger["members"];
  userId: string;
  expense?: GroupLedger["expenses"][number];
  today: string;
}) {
  const [amount, setAmount] = useState(expense ? editRubles(expense.amount_minor) : "");
  const [selected, setSelected] = useState(expense?.splits.map(({ userId }) => userId) ?? members.map(({ id }) => id));
  const [fields, setFields] = useState({
    category: expense?.category ?? "",
    payer: expense?.payer_id ?? userId,
    description: expense?.description ?? "",
    date: expense?.spent_on ?? today,
  });
  function change(field: keyof typeof fields, value: string) {
    setFields((previous) => ({ ...previous, [field]: value }));
  }
  const dateRelation = expenseDateRelation(fields.date, today);
  const minor = parseRubles(amount);
  const splits = minor && selected.length ? splitEqually(minor, selected) : [];
  const allocations = new Map(splits.map(({ userId, amountMinor }) => [userId, amountMinor]));

  return (
    <ActionForm action={saveExpense} submit="Сохранить расход">
      <input type="hidden" name="groupId" value={groupId} />
      {expense && <>
        <input type="hidden" name="expenseId" value={expense.id} />
        <input type="hidden" name="revision" value={expense.revision} />
      </>}
      <div className="grid gap-4 sm:grid-cols-2">
        <label>Сумма, ₽<input name="amount" inputMode="decimal" placeholder="0,00" required maxLength={19}
          value={amount} onChange={(event) => setAmount(event.target.value)} /></label>
        <div className="min-w-0">
          <label>Дата<input type="date" name="date" required value={fields.date}
            aria-describedby={dateRelation === "future" || dateRelation === "past-period" ? "expense-date-note" : undefined}
            onChange={(event) => change("date", event.target.value)} /></label>
          {dateRelation === "future" && <p id="expense-date-note" role="status" className="mt-2 rounded-lg bg-amber-50 p-2 text-sm text-amber-950">Дата в будущем. При сохранении расход сразу изменит общий баланс и долги, но войдёт в месячную аналитику только после наступления этой даты.</p>}
          {dateRelation === "past-period" && <p id="expense-date-note" role="status" className="mt-2 text-sm text-slate-600">Расход относится к прошлому месяцу и будет отражён в аналитике этого периода и общем балансе.</p>}
        </div>
        <label>Категория<select name="category" required value={fields.category}
          onChange={(event) => change("category", event.target.value)}>
          {!expenseCategories.includes(fields.category as typeof expenseCategories[number]) && fields.category &&
            <option value={fields.category}>{fields.category}</option>}
          <option value="" disabled>Выберите категорию</option>
          {expenseCategories.map((category) => <option key={category} value={category}>{category}</option>)}
        </select></label>
        <label>Плательщик<select name="payer" value={fields.payer} required
          onChange={(event) => change("payer", event.target.value)}>
          {members.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
        </select></label>
      </div>
      <label>Описание <span className="font-normal text-slate-500">(необязательно)</span>
        <textarea name="description" rows={3} maxLength={500} value={fields.description}
          onChange={(event) => change("description", event.target.value)} />
      </label>
      <fieldset className="rounded-xl border border-slate-200 px-4 pb-2">
        <legend className="px-1 text-sm font-semibold">Разделить между</legend>
        <div className="divide-y divide-slate-100">
          {members.map(({ id, name }) => (
            <label key={id} className="!flex min-h-11 items-center gap-3 py-2">
              <input type="checkbox" className="size-4 shrink-0 accent-indigo-700" name="members" value={id}
                checked={selected.includes(id)}
                onChange={(event) => setSelected(event.target.checked ? [...selected, id] : selected.filter((item) => item !== id))} />
              <span className="min-w-0 flex-1 break-words">{name}</span>
              {allocations.has(id) && <span className="tabular-nums text-slate-700">{money(allocations.get(id)!)}</span>}
            </label>
          ))}
        </div>
      </fieldset>
      <p className="text-sm text-slate-600" aria-live="polite">
        {selected.length ? `Участников разделения: ${selected.length}` : "Выберите хотя бы одного участника."}
      </p>
    </ActionForm>
  );
}
