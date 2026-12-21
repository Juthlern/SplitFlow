"use client";

import { useRef, useState, type FormEvent } from "react";
import { ClipboardCopy, RefreshCw } from "lucide-react";
import { money } from "@/lib/domain/money";
import type { InsightSource, InsightView, ReminderDraft } from "@/lib/ai/assistant";

const sourceNames: Record<InsightSource, string> = {
  statistics: "Автоматический анализ",
  mock: "Демо-режим",
  gigachat: "GigaChat",
  "openai-compatible": "Совместимый AI-провайдер",
  ollama: "Локальная модель",
};

const dateFormat = new Intl.DateTimeFormat("ru-RU", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });

export function InsightsAssistant({ groupId, initial, mode, debts, initialDebtorId }: {
  groupId: string;
  initial: InsightView;
  mode: InsightSource;
  debts: readonly { id: string; name: string; amountMinor: number }[];
  initialDebtorId?: string;
}) {
  const [insight, setInsight] = useState(initial);
  const [analysisError, setAnalysisError] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [debtorId, setDebtorId] = useState(
    debts.some(({ id }) => id === initialDebtorId) ? initialDebtorId! : debts[0]?.id ?? "",
  );
  const [tone, setTone] = useState("friendly");
  const [generating, setGenerating] = useState(false);
  const [reminder, setReminder] = useState<ReminderDraft | null>(null);
  const [reminderError, setReminderError] = useState("");
  const [copyStatus, setCopyStatus] = useState("");
  const draft = useRef<HTMLTextAreaElement>(null);

  async function request(payload: Record<string, string>) {
    const response = await fetch("/api/insights", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...payload, groupId }),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(typeof result.error === "string" ? result.error : "Запрос не выполнен.");
    return result;
  }

  async function regenerate() {
    setRefreshing(true);
    setAnalysisError("");
    try {
      const { insight: next } = await request({ type: "analyze" });
      setInsight(next);
    } catch (error) {
      setAnalysisError(error instanceof Error ? error.message : "Не удалось обновить анализ.");
    } finally {
      setRefreshing(false);
    }
  }

  async function generate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setGenerating(true);
    setReminder(null);
    setReminderError("");
    setCopyStatus("");
    try {
      const result = await request({ type: "remind", debtorId, tone });
      setReminder({ text: result.text, source: result.source });
    } catch (error) {
      setReminderError(error instanceof Error ? error.message : "Не удалось подготовить напоминание.");
    } finally {
      setGenerating(false);
    }
  }

  async function copy() {
    if (!reminder?.text.trim()) return;
    try {
      await navigator.clipboard.writeText(reminder.text);
      setCopyStatus("Текст скопирован.");
    } catch {
      draft.current?.focus();
      draft.current?.select();
      setCopyStatus("Текст выделен. Скопируйте его с клавиатуры или из меню.");
    }
  }

  function clearDraft() {
    setReminder(null);
    setCopyStatus("");
    setReminderError("");
  }

  return (
    <div className="space-y-4">
      <section className="panel space-y-4" aria-busy={refreshing}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <h2 className="text-lg font-semibold">Анализ расходов</h2>
            <p className="text-sm text-slate-600">Режим группы — {sourceNames[mode]}</p>
          </div>
          <button type="button" className="button gap-2" onClick={regenerate} disabled={refreshing}>
            <RefreshCw size={17} aria-hidden />{refreshing ? "Анализируем…" : "Обновить анализ"}
          </button>
        </div>
        <p className="text-sm text-slate-600">
          <span className="rounded-full bg-indigo-50 px-2.5 py-1 font-medium text-indigo-800">{sourceNames[insight.source]}</span>
          {" "}<time dateTime={insight.createdAt}>{dateFormat.format(new Date(insight.createdAt))} UTC</time>
          {insight.cached && " · Сохранённый результат"}
        </p>
        {analysisError && <p role="alert" className="text-sm text-red-800">{analysisError}</p>}
        {insight.notice && <p role="status" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-950">{insight.notice}</p>}
        <div className="space-y-2 text-sm leading-6 text-slate-700" aria-live="polite">
          {insight.paragraphs.map((text) => <p key={text}>{text}</p>)}
        </div>
      </section>
      <section id="reminder" className="panel scroll-mt-4 space-y-4">
        <h2 className="text-lg font-semibold">Рекомендации по экономии</h2>
        <ul className="grid gap-3 md:grid-cols-2">
          {insight.recommendations.map(({ title, reason }) => (
            <li key={title} className="rounded-lg bg-slate-50 p-3 text-sm">
              <p className="font-semibold text-slate-900">{title}</p>
              <p className="mt-1 leading-6 text-slate-700">{reason}</p>
            </li>
          ))}
        </ul>
      </section>
      <section className="panel space-y-4">
        <h2 className="text-lg font-semibold">Напоминание о задолженности</h2>
        {debts.length === 0 ? <p className="text-sm text-slate-600">Сейчас в этой группе никто не должен вам денег.</p> : (
          <>
            <form onSubmit={generate} className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <label>Задолженность
                  <select value={debtorId} disabled={generating} onChange={(event) => { setDebtorId(event.target.value); clearDraft(); }}>
                    {debts.map(({ id, name, amountMinor }) => <option value={id} key={id}>{name} · {money(amountMinor)}</option>)}
                  </select>
                </label>
                <label>Тон
                  <select value={tone} disabled={generating} onChange={(event) => { setTone(event.target.value); clearDraft(); }}>
                    <option value="friendly">Дружелюбный</option>
                    <option value="neutral">Нейтральный</option>
                    <option value="business">Деловой</option>
                  </select>
                </label>
              </div>
              <button type="submit" className="button" disabled={generating}>{generating ? "Готовим…" : "Подготовить напоминание"}</button>
            </form>
            {reminderError && <p role="alert" className="text-sm text-red-800">{reminderError}</p>}
            {reminder && (
              <div className="space-y-2">
                <p role="status" className="text-sm text-slate-600">Источник черновика — {reminder.source === "gigachat" ? "GigaChat" : "Шаблон"}</p>
                <label className="block text-sm font-medium">Текст напоминания
                  <textarea rows={3} ref={draft} className="field" value={reminder.text}
                    onChange={(event) => { setReminder({ ...reminder, text: event.target.value }); setCopyStatus(""); }} />
                </label>
                <button type="button" className="button gap-2" onClick={copy} disabled={!reminder.text.trim()}><ClipboardCopy size={17} aria-hidden />Скопировать</button>
                {copyStatus && <p role="status" className="text-sm text-slate-600">{copyStatus}</p>}
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
}
