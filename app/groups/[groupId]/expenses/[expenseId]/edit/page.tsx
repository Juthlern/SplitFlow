import Link from "next/link";
import { notFound } from "next/navigation";
import { ExpenseForm } from "@/components/expense-form";
import { ActionForm } from "@/components/action-form";
import { getLedger } from "@/lib/supabase/ledger";
import { deleteExpense } from "../../../../finance-actions";
import { reportingCalendar } from "@/lib/reporting-calendar";
import { expenseEditAccess } from "@/lib/domain/expense-access";

export default async function EditExpensePage({ params }: { params: Promise<{ groupId: string; expenseId: string }> }) {
  const { groupId, expenseId } = await params;
  const { expenses, members, userId } = await getLedger(groupId);
  // getLedger has already checked membership under RLS. Only a group member may see this distinction.
  const access = expenseEditAccess(expenses, expenseId, userId);
  if (access.kind === "missing") notFound();
  if (access.kind === "forbidden") return (
    <div className="screen">
      <section className="panel max-w-3xl space-y-3">
        <h1 className="screen-title">Недостаточно прав</h1>
        <p className="text-slate-700">Редактировать и удалять расход может только его автор.</p>
        <Link href={`/groups/${groupId}/expenses#expense-${expenseId}`} className="button-secondary">Вернуться к расходам</Link>
      </section>
    </div>
  );
  const expense = access.expense;

  return (
    <div className="screen">
      <Link href={`/groups/${groupId}/expenses`} className="button-secondary">К расходам</Link>
      <h1 className="screen-title">Редактирование расхода</h1>
      <div className="panel max-w-3xl">
        <ExpenseForm key={expense.revision} groupId={groupId} members={members} userId={userId} expense={expense} today={reportingCalendar().today} />
      </div>
      <details className="panel max-w-3xl">
        <summary className="cursor-pointer font-medium text-red-800">Удалить расход</summary>
        <p className="my-3 text-sm text-slate-700">Расход и его доли исчезнут из истории. Балансы группы пересчитаются.</p>
        <ActionForm action={deleteExpense} submit="Подтвердить удаление">
          <input type="hidden" name="groupId" value={groupId} />
          <input type="hidden" name="expenseId" value={expenseId} />
          <input type="hidden" name="revision" value={expense.revision} />
        </ActionForm>
      </details>
    </div>
  );
}
