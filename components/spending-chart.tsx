"use client";

import { Pie, PieChart, ResponsiveContainer } from "recharts";
import { money } from "@/lib/domain/money";

const colors = ["#4338ca", "#818cf8", "#0f766e", "#c2410c", "#8d3880", "#2563eb"];

export function SpendingChart({ rows }: { rows: { id: string; name: string; paid: number }[] }) {
  const slices = rows.filter(({ paid }) => paid > 0).map((row, i) => ({ ...row, fill: colors[i % colors.length] }));
  const swatches = new Map(slices.map(({ id, fill }) => [id, fill]));

  return (
    <section className="panel">
      <h2 className="text-lg font-semibold">Кто сколько заплатил</h2>
      {slices.length === 0 ? <p className="mt-4 text-sm text-slate-600">Диаграмма появится после первого расхода.</p> : (
        <div className="mt-4 grid items-center gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <div className="h-52 min-w-0" aria-hidden="true">
            <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 200, height: 208 }}>
              <PieChart><Pie data={slices} nameKey="name" dataKey="paid" innerRadius="58%" outerRadius="92%" isAnimationActive={false} /></PieChart>
            </ResponsiveContainer>
          </div>
          <ul className="space-y-2 text-sm">
            {rows.map((row) => (
              <li key={row.id} className="flex flex-wrap items-center justify-between gap-x-3">
                <span className="flex min-w-0 items-center gap-2 break-words">
                  <span className="size-2.5 shrink-0 rounded-full" aria-hidden
                    style={{ backgroundColor: swatches.get(row.id) ?? "#cbd5e1" }} />
                  <span className="min-w-0 break-words">{row.name}</span>
                </span>
                <span className="tabular-nums text-slate-700">{money(row.paid)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
