"use client";

import { useState } from "react";
import { ActionForm } from "./action-form";
import { saveExpense } from "@/app/groups/finance-actions";
import { splitEqually } from "@/lib/domain/finance";
import { allocateExpense, initialSplitMode, type SplitMode } from "@/lib/domain/allocations";
import { editRubles, money, parseRubles } from "@/lib/domain/money";
import type { GroupLedger } from "@/lib/supabase/ledger";

const expenseCategories = ["Продукты", "Транспорт", "Кафе", "Жильё", "Развлечения", "Здоровье", "Связь", "Другое"] as const;

export function ExpenseForm({ groupId, members, userId, expense, today, flexibleEnabled }: {
  groupId: string;
  members: GroupLedger["members"];
  userId: string;
  expense?: GroupLedger["expenses"][number];
  today: string;
  flexibleEnabled: boolean;
}) {
  const [amount, setAmount] = useState(expense ? editRubles(expense.amount_minor) : "");
  const [selected, setSelected] = useState(expense?.splits.map(({ userId }) => userId) ?? members.map(({ id }) => id));
  const [mode, setMode] = useState<SplitMode>(() => expense ? initialSplitMode(expense.amount_minor, expense.splits) : "equal");
  const [shares, setShares] = useState<Record<string, string>>(() => Object.fromEntries(
    (expense?.splits ?? []).map(({ userId, amountMinor }) => [userId, editRubles(amountMinor)]),
  ));
  const [fields, setFields] = useState({
    category: expense?.category ?? "",
    payer: expense?.payer_id ?? userId,
    description: expense?.description ?? "",
    date: expense?.spent_on ?? today,
  });
  function change(field: keyof typeof fields, value: string) {
    setFields((previous) => ({ ...previous, [field]: value }));
  }
  const minor = parseRubles(amount);
  const splits = minor ? allocateExpense(minor, selected, mode, new Map(Object.entries(shares))) : null;
  const allocations = new Map((splits ?? []).map(({ userId, amountMinor }) => [userId, amountMinor]));

  function changeMode(next: SplitMode) {
    if (next === mode) return;
    if (selected.length && next !== "equal") {
      const proposed = next === "percentage" ? splitEqually(10_000, selected)
        : splits ?? (minor ? splitEqually(minor, selected) : []);
      setShares(Object.fromEntries(proposed.map(({ userId, amountMinor }) => [userId, editRubles(amountMinor)])));
    }
    setMode(next);
  }

  return (
    <ActionForm action={saveExpense} submit="Сохранить расход" disabled={!splits || (!flexibleEnabled && mode !== "equal")}>
      <input type="hidden" name="groupId" value={groupId} />
      {expense && <>
        <input type="hidden" name="expenseId" value={expense.id} />
        <input type="hidden" name="revision" value={expense.revision} />
      </>}
      <div className="grid gap-4 sm:grid-cols-2">
        <label>Сумма, ₽<input name="amount" inputMode="decimal" placeholder="0,00" required maxLength={19}
          value={amount} onChange={(event) => setAmount(event.target.value)} /></label>
        <label>Дата<input type="date" name="date" required value={fields.date}
          onChange={(event) => change("date", event.target.value)} /></label>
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
      {!flexibleEnabled && mode !== "equal" && <p role="status" className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">Редактирование неравных долей временно недоступно. Сохранённые доли не изменятся.</p>}
      {flexibleEnabled ? <label>Как разделить расход
        <select name="splitMode" value={mode} onChange={(event) => changeMode(event.target.value as SplitMode)}>
          <option value="equal">Поровну</option>
          <option value="percentage">В процентах</option>
          <option value="exact">Точные суммы</option>
        </select>
      </label> : <input type="hidden" name="splitMode" value={mode} />}
      <fieldset className="rounded-xl border border-slate-200 px-4 pb-2">
        <legend className="px-1 text-sm font-semibold">Разделить между</legend>
        <div className="divide-y divide-slate-100">
          {members.map(({ id, name }) => (
            <div key={id} className="grid items-center gap-2 py-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,10rem)]">
              <label className="!flex min-h-11 items-center gap-3">
                <input type="checkbox" className="size-4 shrink-0 accent-indigo-700" name="members" value={id}
                  checked={selected.includes(id)}
                  onChange={(event) => setSelected(event.target.checked ? [...selected, id] : selected.filter((item) => item !== id))} />
                <span className="min-w-0 flex-1 break-words">{name}</span>
                {allocations.has(id) && <span className="tabular-nums font-semibold text-slate-700">{money(allocations.get(id)!)}</span>}
              </label>
              {mode !== "equal" && selected.includes(id) && <label className="text-sm">{mode === "percentage" ? "Доля, %" : "Доля, ₽"}
                <input name={`share-${id}`} aria-label={`Доля: ${name}`} value={shares[id] ?? ""} maxLength={19}
                  required inputMode="decimal" onChange={(event) => setShares((previous) => ({ ...previous, [id]: event.target.value }))} />
              </label>}
            </div>
          ))}
        </div>
      </fieldset>
      <p className="text-sm text-slate-600" aria-live="polite">
        {!selected.length ? "Выберите хотя бы одного участника." : !minor ? "Введите общую сумму расхода."
          : !splits ? mode === "percentage" ? "Сумма процентов должна быть ровно 100%." : "Сумма долей должна совпадать с общей суммой расхода."
          : `Участников: ${selected.length}. Распределено: ${money(minor)}.`}
      </p>
    </ActionForm>
  );
}
