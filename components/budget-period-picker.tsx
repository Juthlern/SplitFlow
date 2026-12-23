"use client";

import { useState } from "react";
import { isMonth } from "@/lib/domain/analytics";

const monthNames = ["Январь", "Февраль", "Март", "Апрель", "Май", "Июнь", "Июль", "Август", "Сентябрь", "Октябрь", "Ноябрь", "Декабрь"];

export function BudgetPeriodPicker({ path, period, current }: { path: string; period: string; current: string }) {
  const [year, setYear] = useState(period.slice(0, 4));
  const [month, setMonth] = useState(period.slice(5, 7));
  const chosenPeriod = `${year}-${month}`;
  const validMonth = isMonth(chosenPeriod);
  const valid = validMonth && chosenPeriod <= current;
  return (
    <form action={`${path}#budget`} method="get" className="grid min-w-0 gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
      <input type="hidden" name="month" value={chosenPeriod} />
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_minmax(0,5.75rem)] gap-2">
        <label className="min-w-0">Месяц
          <select value={month} onChange={(event) => setMonth(event.target.value)} className="max-w-full">
            {monthNames.map((name, index) => {
              const value = String(index + 1).padStart(2, "0");
              return <option key={value} value={value}>{name}</option>;
            })}
          </select>
        </label>
        <label className="min-w-0">Год
          <input value={year} onChange={(event) => setYear(event.target.value.replace(/\D/g, "").slice(0, 4))}
            type="text" inputMode="numeric" pattern="[0-9]{4}" required maxLength={4} className="max-w-full" />
        </label>
      </div>
      <button type="submit" disabled={!valid} className="button-secondary min-h-11 w-full disabled:opacity-50 sm:w-auto">Показать</button>
      {!valid && <p role="status" className="text-xs text-amber-800 sm:col-span-2">{validMonth ? "Будущие месяцы пока недоступны. Выберите текущий или предыдущий месяц." : "Укажите корректный месяц и год."}</p>}
    </form>
  );
}
