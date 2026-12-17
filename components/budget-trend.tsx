"use client";

import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { BudgetAnalytics } from "@/lib/domain/analytics";
import { money } from "@/lib/domain/money";

export function BudgetTrend({ points, projected }: {
  points: BudgetAnalytics["trend"];
  projected: boolean;
}) {
  return (
    <figure className="panel">
      <figcaption className="text-lg font-semibold">Накопленные расходы</figcaption>
      <div className="mt-2 flex flex-wrap gap-4 text-sm text-slate-600">
        <span className="inline-flex items-center gap-2"><span className="w-5 border-t-2 border-indigo-700" aria-hidden /> Факт</span>
        {projected && <span className="inline-flex items-center gap-2"><span className="w-5 border-t-2 border-dashed border-teal-700" aria-hidden /> Прогноз</span>}
      </div>
      <div className="mt-4 h-56 min-w-0 sm:h-64" aria-label="График накопленных расходов по дням месяца">
        <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 280, height: 224 }}>
          <LineChart data={points} margin={{ top: 8, right: 12, bottom: 8, left: 0 }}>
            <CartesianGrid vertical={false} stroke="#e2e8f0" />
            <XAxis dataKey="date" tickFormatter={(value: string) => value.slice(8)} minTickGap={20} tick={{ fontSize: 11 }} />
            <YAxis width={72} tick={{ fontSize: 10 }} tickFormatter={(value: number) =>
              `${new Intl.NumberFormat("ru-RU", { notation: "compact", maximumFractionDigits: 2 }).format(value / 100)} ₽`} />
            <Tooltip formatter={(value) => typeof value === "number" && Number.isSafeInteger(value) ? money(value) : "—"} />
            <Line type="linear" dataKey="actualMinor" name="Факт" stroke="#4338ca" strokeWidth={2}
              dot={false} isAnimationActive={false} />
            {projected && <Line type="linear" dataKey="projectedMinor" name="Прогноз" stroke="#0f766e" strokeWidth={2}
              strokeDasharray="5 4" dot={false} isAnimationActive={false} />}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </figure>
  );
}
