import Link from "next/link";
import { ExpenseForm } from "@/components/expense-form";
import { getLedger } from "@/lib/supabase/ledger";
import { reportingCalendar } from "@/lib/reporting-calendar";

export default async function NewExpensePage({ params }: { params: Promise<{ groupId: string }> }) {
  const { groupId } = await params;
  const { members, userId } = await getLedger(groupId);

  return (
    <div className="screen">
      <Link href={`/groups/${groupId}/expenses`} className="text-sm text-indigo-700 underline">К расходам</Link>
      <h1 className="screen-title">Новый расход</h1>
      <div className="panel max-w-3xl"><ExpenseForm groupId={groupId} members={members} userId={userId} today={reportingCalendar().today} flexibleEnabled={process.env.FLEXIBLE_SPLITS_ENABLED === "true"} /></div>
    </div>
  );
}
