import type { ReactNode } from "react";
import { GroupNavigation } from "@/components/group-navigation";
import { getGroup } from "@/lib/supabase/ledger";

export default async function GroupLayout({ children, params }: {
  children: ReactNode;
  params: Promise<{ groupId: string }>;
}) {
  const { groupId } = await params;
  const { supabase } = await getGroup(groupId);
  const { data, error } = await supabase.from("groups").select("id, name").order("name").order("id");
  if (error) throw new Error("Cannot load group navigation.");

  return (
    <div className="min-h-screen bg-slate-50 lg:grid lg:grid-cols-[15rem_minmax(0,1fr)]">
      <GroupNavigation groupId={groupId} groups={data} />
      <main className="min-w-0">{children}</main>
    </div>
  );
}
