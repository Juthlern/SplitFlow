"use client";

import { useSyncExternalStore } from "react";
import { Pie, PieChart, ResponsiveContainer } from "recharts";
import { money } from "@/lib/domain/money";

const colors = ["#4338ca", "#818cf8", "#0f766e", "#c2410c", "#8d3880", "#2563eb"];
const changeEvent = "splitflow-chart-colors";
const empty = "{}";

function subscribe(callback: () => void) {
  window.addEventListener(changeEvent, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(changeEvent, callback);
    window.removeEventListener("storage", callback);
  };
}

function readColors(key: string) {
  try { return window.localStorage.getItem(key) ?? empty; } catch { return empty; }
}

function decodeColors(raw: string): Map<string, string> {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return new Map();
    return new Map(Object.entries(parsed).filter((entry): entry is [string, string] =>
      typeof entry[1] === "string" && /^#[0-9a-f]{6}$/i.test(entry[1])));
  } catch { return new Map(); }
}

function saveColors(key: string, values: Map<string, string>) {
  try {
    if (values.size) window.localStorage.setItem(key, JSON.stringify(Object.fromEntries(values)));
    else window.localStorage.removeItem(key);
    window.dispatchEvent(new Event(changeEvent));
  } catch {
    // The chart remains functional if browser storage is disabled.
  }
}

export function SpendingChart({ groupId, rows }: { groupId: string; rows: { id: string; name: string; paid: number }[] }) {
  const key = `splitflow:chart-colors:${groupId}`;
  const raw = useSyncExternalStore(subscribe, () => readColors(key), () => empty);
  const preferred = decodeColors(raw);
  const coloredRows = rows.map((row, i) => ({ ...row, fill: preferred.get(row.id) ?? colors[i % colors.length] }));
  const slices = coloredRows.filter(({ paid }) => paid > 0);

  function change(id: string, value: string) {
    if (!/^#[0-9a-f]{6}$/i.test(value)) return;
    const updated = decodeColors(readColors(key));
    updated.set(id, value);
    saveColors(key, updated);
  }

  return (
    <section className="panel">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">Кто сколько заплатил</h2>
        {preferred.size > 0 && <button className="button-secondary" type="button" onClick={() => saveColors(key, new Map())}>Сбросить цвета</button>}
      </div>
      {slices.length === 0 ? <p className="mt-4 text-sm text-slate-600">Диаграмма появится после первого расхода.</p> : (
        <div className="mt-4 grid items-center gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <div className="h-52 min-w-0" aria-hidden="true">
            <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 200, height: 208 }}>
              <PieChart><Pie data={slices} nameKey="name" dataKey="paid" innerRadius="58%" outerRadius="92%" isAnimationActive={false} /></PieChart>
            </ResponsiveContainer>
          </div>
          <div className="space-y-2">
            <ul className="space-y-2 text-sm">
              {coloredRows.map((row) => (
                <li key={row.id} className="flex flex-wrap items-center justify-between gap-x-3">
                  <label className="flex min-w-0 items-center gap-2 break-words">
                    <input type="color" aria-label={`Цвет участника ${row.name}`} title={`Выбрать цвет: ${row.name}`}
                      className="size-8 shrink-0 cursor-pointer rounded border border-slate-200 bg-white p-0.5"
                      value={row.fill} onChange={(event) => change(row.id, event.target.value)} />
                    <span className="min-w-0 break-words">{row.name}</span>
                  </label>
                  <span className="tabular-nums text-slate-700">{money(row.paid)}</span>
                </li>
              ))}
            </ul>
            <p className="text-xs text-slate-500">Нажмите на цвет для изменения. Выбор сохраняется в этом браузере для группы.</p>
          </div>
        </div>
      )}
    </section>
  );
}
