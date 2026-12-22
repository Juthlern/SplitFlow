import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { saveBudget } from "@/app/groups/budget-actions";
import { isMonth, shiftMonth, type BudgetAnalytics } from "@/lib/domain/analytics";
import { editRubles, money } from "@/lib/domain/money";
import { reportingCalendar } from "@/lib/reporting-calendar";
import { getGroup, type GroupLedger } from "@/lib/supabase/ledger";
import { analyzeLedger } from "@/lib/supabase/budget-analytics";
import { ActionForm } from "./action-form";
import { BudgetTrend } from "./budget-trend";

function percentage(basisPoints: bigint) {
  const absolute = basisPoints < 0n ? -basisPoints : basisPoints;
  return `${basisPoints < 0n ? "−" : ""}${absolute / 100n},${(absolute % 100n).toString().padStart(2, "0")} %`;
}

const formatMonth = new Intl.DateTimeFormat("ru-RU", { month: "long", year: "numeric", timeZone: "UTC" });
const formatDay = new Intl.DateTimeFormat("ru-RU", { day: "numeric", month: "long", timeZone: "UTC" });
const monthLabel = (month: string) => formatMonth.format(new Date(`${month}-01T00:00:00Z`));
const dayLabel = (date: string) => formatDay.format(new Date(`${date}T00:00:00Z`));

const statusLabels = {
  under: "В пределах лимита",
  warning: "Использовано не менее 80% бюджета",
  reached: "Бюджет исчерпан",
  exceeded: "Лимит превышен",
};

function BudgetOverview({ analytics }: { analytics: BudgetAnalytics }) {
  const { budget, totalMinor, forecast } = analytics;
  const missingDate = forecast.status === "insufficient" || forecast.status === "overflow" ? "Оценка недоступна"
    : forecast.status === "closed" ? "Не достигнут" : "За пределами месяца";
  return (
    <>
      <dl className="grid gap-3 sm:grid-cols-3">
        <div><dt className="text-sm text-slate-600">Лимит</dt><dd className="break-words text-xl font-semibold">{budget ? money(budget.limitMinor) : "—"}</dd></div>
        <div><dt className="text-sm text-slate-600">Потрачено</dt><dd className="break-words text-xl font-semibold">{money(totalMinor)}</dd></div>
        <div><dt className="text-sm text-slate-600">{budget && budget.remainingMinor < 0 ? "Перерасход" : "Остаток"}</dt>
          <dd className="break-words text-xl font-semibold">{budget ? money(Math.abs(budget.remainingMinor)) : "—"}</dd></div>
      </dl>
      {budget ? (
        <div className="space-y-2">
          <div className="flex flex-wrap justify-between gap-2 text-sm font-medium">
            <span className={budget.status === "under" ? "text-slate-700" : budget.status === "warning" ? "text-amber-800" : "text-red-800"}>{statusLabels[budget.status]}</span>
            <span className="tabular-nums">{percentage(budget.usageBasisPoints)}</span>
          </div>
          <progress aria-label="Доля использованного бюджета" max={10000}
            className={`h-2 w-full overflow-hidden rounded-full bg-slate-100 [&::-webkit-progress-bar]:bg-slate-100 ${budget.status === "under" ? "[&::-webkit-progress-value]:bg-indigo-700 [&::-moz-progress-bar]:bg-indigo-700" : budget.status === "warning" ? "[&::-webkit-progress-value]:bg-amber-600 [&::-moz-progress-bar]:bg-amber-600" : "[&::-webkit-progress-value]:bg-red-700 [&::-moz-progress-bar]:bg-red-700"}`}
            value={Number(budget.usageBasisPoints > 10000n ? 10000n : budget.usageBasisPoints)} />
        </div>
      ) : <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-700">Бюджет на этот месяц пока не установлен.</p>}
      {budget && (
        <dl className="grid gap-3 rounded-xl bg-slate-50 p-3 text-sm sm:grid-cols-2">
          <div><dt className="text-slate-600">Порог 80%</dt><dd className="font-medium">{budget.threshold
            ? `${dayLabel(budget.threshold.date)} · ${budget.threshold.projected ? "оценка" : "факт"}` : missingDate}</dd></div>
          <div><dt className="text-slate-600">Исчерпание бюджета</dt><dd className="font-medium">{budget.exhaustion
            ? `${dayLabel(budget.exhaustion.date)} · ${budget.exhaustion.projected ? "оценка" : "факт"}` : missingDate}</dd></div>
          {budget.recommendedDailyMinor !== null && <div><dt className="text-slate-600">Рекомендуемый лимит на день</dt><dd className="font-medium">{money(budget.recommendedDailyMinor)}</dd></div>}
          {forecast.status === "available" && <>
            <div><dt className="text-slate-600">Прогноз к концу месяца</dt><dd className="font-medium">{money(forecast.projectedEndMinor)}</dd></div>
            <div><dt className="text-slate-600">Ожидаемый перерасход</dt><dd className="font-medium">{money(forecast.expectedOverspendMinor)}</dd></div>
          </>}
        </dl>
      )}
      {forecast.status === "insufficient" && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Для прогноза нужны минимум три завершённых дня месяца и расходы хотя бы в два из них.</p>}
      {forecast.status === "overflow" && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Прогноз превышает поддерживаемый диапазон сумм. Фактические расходы показаны выше.</p>}
      {forecast.status === "closed" && <p className="text-sm text-slate-600">Период завершён. Показаны фактические расходы.</p>}
      {forecast.status === "available" && <p className="text-sm text-slate-600">Прогноз — оценка при текущем среднем темпе расходов.</p>}
    </>
  );
}

export async function BudgetPanel({ groupId, selectedMonth, saved, ledger }: {
  groupId: string;
  selectedMonth: string | undefined;
  saved: boolean;
  ledger: GroupLedger;
}) {
  const { today: asOf, timeZone } = reportingCalendar();
  const current = asOf.slice(0, 7);
  const month = selectedMonth && isMonth(selectedMonth) && selectedMonth <= current ? selectedMonth : current;
  const previous = shiftMonth(month, -1);
  const next = month < current ? shiftMonth(month, 1) : null;
  const { group, userId, supabase } = await getGroup(groupId);
  const result = await supabase.from("budgets").select("limit_minor")
    .eq("group_id", groupId).eq("month", `${month}-01`).maybeSingle();
  let analytics: BudgetAnalytics | undefined;
  if (!result.error) {
    try {
      analytics = analyzeLedger(ledger, month, asOf, result.data?.limit_minor ?? null);
    } catch (error) {
      if (!(error instanceof RangeError)) throw error;
    }
  }
  const path = `/groups/${groupId}`;
  const names = new Map(ledger.members.map(({ id, name }) => [id, name]));
  const top = analytics?.categories[0];
  const periodHref = (period: string) => `${path}?month=${period}#budget`;

  return (
    <div id="budget" className="scroll-mt-4 space-y-4">
      <section className="panel space-y-4">
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div><h2 className="text-lg font-semibold">Месячный бюджет</h2><p className="text-sm text-slate-600">{monthLabel(month)}</p>
            {month === current && <p className="mt-1 text-xs text-slate-600">На {dayLabel(asOf)} · {timeZone}</p>}
          </div>
          <nav aria-label="Периоды бюджета" className="flex items-center gap-2 text-sm">
            {previous && <Link className="inline-flex min-h-10 items-center rounded-lg border px-2 text-indigo-700 hover:bg-indigo-50" href={periodHref(previous)} scroll={false} aria-label="Предыдущий месяц"><ChevronLeft size={18} aria-hidden /></Link>}
            {month !== current && <Link className="button-secondary" href={periodHref(current)} scroll={false}>Текущий месяц</Link>}
            {next && <Link className="inline-flex min-h-10 items-center rounded-lg border px-2 text-indigo-700 hover:bg-indigo-50" href={periodHref(next)} scroll={false} aria-label="Следующий месяц"><ChevronRight size={18} aria-hidden /></Link>}
          </nav>
        </header>
        <form action={`${path}#budget`} method="get" className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <label className="min-w-0 sm:w-56">Период<input name="month" type="month" required max={current} defaultValue={month} key={month} /></label>
          <button type="submit" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-indigo-700 hover:bg-indigo-50 sm:w-auto">Показать</button>
        </form>
        {saved && <p role="status" className="rounded-lg bg-indigo-50 p-3 text-sm text-indigo-900">Бюджет сохранён.</p>}
        {analytics ? <BudgetOverview analytics={analytics} /> : <p role="alert" className="text-sm text-red-800">Не удалось рассчитать бюджет. Проверьте данные группы или повторите загрузку.</p>}
        <p className="text-sm text-slate-600">{group.owner_id === userId ? "Как владелец группы, вы можете устанавливать и менять месячный лимит." : "Месячный лимит устанавливает владелец группы; участникам доступен просмотр."}</p>
        {group.owner_id === userId && !result.error && (
          <details className="rounded-lg border border-slate-200 p-3">
            <summary className="disclosure-button">{result.data ? "Изменить бюджет" : "Установить бюджет"} <ChevronRight size={16} aria-hidden /></summary>
            <div className="mt-3 max-w-xs">
              <ActionForm key={`${month}-${result.data?.limit_minor ?? ""}`} action={saveBudget} submit="Сохранить бюджет">
                <input type="hidden" name="groupId" value={groupId} />
                <input type="hidden" name="month" value={month} />
                <label>Лимит, ₽<input name="amount" required inputMode="decimal" maxLength={19}
                  defaultValue={result.data ? editRubles(result.data.limit_minor) : ""} /></label>
              </ActionForm>
            </div>
          </details>
        )}
      </section>
      {analytics && (
        <div className="grid gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          {analytics.expenseCount > 0
            ? <BudgetTrend points={analytics.trend} projected={analytics.forecast.status === "available"} />
            : <section className="panel"><h2 className="text-lg font-semibold">Накопленные расходы</h2><p className="mt-3 text-sm text-slate-600">За этот период расходов пока нет.</p></section>}
          <section className="panel space-y-3">
            <h2 className="text-lg font-semibold">Расходы по категориям</h2>
            {analytics.categories.length ? (
              <ul className="space-y-2">
                {analytics.categories.map(({ key, totalMinor }) => (
                  <li key={key} className="space-y-1">
                    <div className="flex flex-wrap justify-between gap-x-3 text-sm"><span className="min-w-0 break-words">{key}</span><span className="tabular-nums">{money(totalMinor)}</span></div>
                    <div className="h-1 overflow-hidden rounded bg-indigo-50" aria-hidden><div className="h-full rounded bg-indigo-600" style={{ width: `${totalMinor / analytics.totalMinor * 100}%` }} /></div>
                  </li>
                ))}
              </ul>
            ) : <p className="text-sm text-slate-600">Категории появятся после первого расхода.</p>}
            {analytics.participants.length > 0 && (
              <details className="border-t border-slate-100 pt-3">
                <summary className="cursor-pointer text-sm font-medium text-indigo-700">Кто сколько заплатил за период</summary>
                <ul className="mt-2 space-y-1 text-sm">
                  {analytics.participants.map(({ key, totalMinor }) => <li key={key} className="flex flex-wrap justify-between gap-x-3"><span className="break-words">{names.get(key) ?? "Участник"}</span><span>{money(totalMinor)}</span></li>)}
                </ul>
              </details>
            )}
          </section>
          <section className="panel space-y-2 xl:col-span-2">
            <h2 className="text-lg font-semibold">Итог по расходам</h2>
            {top ? <p className="break-words text-sm text-slate-700">Больше всего потратили в категории <strong>«{top.key}»</strong> — <strong>{money(top.totalMinor)}</strong>.</p> : <p className="text-sm text-slate-700">В этом месяце пока нет расходов для анализа.</p>}
            {analytics.averageDailyMinor !== null && <p className="text-sm text-slate-700">В среднем за завершённый день — <strong>{money(analytics.averageDailyMinor)}</strong>.</p>}
            {analytics.comparison ? (
              <p className="text-sm text-slate-700">За первые {analytics.comparison.days} дней потрачено <strong>{money(analytics.comparison.currentMinor)}</strong>. За столько же дней прошлого месяца — <strong>{money(analytics.comparison.previousMinor)}</strong>. Изменение — <strong>{percentage(analytics.comparison.changeBasisPoints)}</strong>.</p>
            ) : <p className="text-sm text-slate-600">Пока недостаточно данных для сравнения с прошлым месяцем.</p>}
          </section>
        </div>
      )}
    </div>
  );
}
