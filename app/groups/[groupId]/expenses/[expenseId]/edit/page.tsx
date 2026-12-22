import Link from "next/link";
import { notFound } from "next/navigation";
import { ExpenseForm } from "@/components/expense-form";
import { ActionForm } from "@/components/action-form";
import { getLedger } from "@/lib/supabase/ledger";
import { deleteExpense } from "../../../../finance-actions";

export default async function EditExpensePage({ params }: { params: Promise<{ groupId: string; expenseId: string }> }) {
  const { groupId, expenseId } = await params;
  const { expenses, members, userId } = await getLedger(groupId);
  const expense = expenses.find(({ id, created_by }) => id === expenseId && created_by === userId);
  if (!expense) notFound();

  return (
    <div className="screen">
      <Link href={`/groups/${groupId}/expenses`} className="text-sm text-indigo-700 underline">К расходам</Link>
      <h1 className="screen-title">Редактирование расхода</h1>
      <div className="panel max-w-3xl">
        <ExpenseForm key={expense.revision} groupId={groupId} members={members} userId={userId} expense={expense} today={expense.spent_on} flexibleEnabled={process.env.FLEXIBLE_SPLITS_ENABLED === "true"} />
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
