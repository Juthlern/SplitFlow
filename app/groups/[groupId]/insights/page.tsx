import { InsightsAssistant } from "@/components/insights-assistant";
import { initialInsight, insightMode, readInsightInputs } from "@/lib/ai/runtime";
import { getGroup, getLedger, groupDebts } from "@/lib/supabase/ledger";

export default async function InsightsPage({ params, searchParams }: {
  params: Promise<{ groupId: string }>;
  searchParams: Promise<{ debtorId?: string }>;
}) {
  const { groupId } = await params;
  const { debtorId } = await searchParams;
  const ledger = await getLedger(groupId);
  const { supabase } = await getGroup(groupId);
  const reading = await readInsightInputs(supabase, groupId, ledger);
  const initial = await initialInsight(reading);
  const debts = groupDebts(ledger).transfers.filter(({ toUserId }) => toUserId === ledger.userId).map((debt) => ({
    id: debt.fromUserId, name: ledger.names.get(debt.fromUserId) ?? "Участник", amountMinor: debt.amountMinor,
  }));

  return (
    <section className="screen">
      <h1 className="screen-title">AI-помощник</h1>
      <InsightsAssistant key={`${groupId}-${reading.fingerprint}`} groupId={groupId}
        initial={initial} mode={insightMode(groupId)} debts={debts} initialDebtorId={debtorId} />
    </section>
  );
}
