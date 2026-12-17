import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { ActionForm } from "@/components/action-form";
import { requireUser } from "@/lib/supabase/auth";
import { createInvite, revokeInvite } from "../actions";

const dateFormat = new Intl.DateTimeFormat("ru-RU", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "UTC",
});

export default async function GroupPage({ params }: { params: Promise<{ groupId: string }> }) {
  const { supabase, userId } = await requireUser();
  const { groupId } = await params;
  if (!z.uuid().safeParse(groupId).success) notFound();

  const { data: group, error: groupError } = await supabase
    .from("groups").select("id, name, owner_id").eq("id", groupId).maybeSingle();
  if (groupError) throw new Error("Cannot load group.");
  if (!group) notFound();

  const isOwner = group.owner_id === userId;
  const [membersResult, invitesResult] = await Promise.all([
    supabase.from("group_members").select("user_id, profiles(display_name)").eq("group_id", groupId).order("joined_at"),
    isOwner
      ? supabase.from("invites").select("id, expires_at, revoked_at").eq("group_id", groupId).order("created_at", { ascending: false })
      : { data: [], error: null },
  ]);
  if (membersResult.error || invitesResult.error) throw new Error("Cannot load group details.");

  return (
    <main className="mx-auto max-w-3xl space-y-8 px-6 py-10">
      <div className="space-y-2">
        <Link className="text-sm underline" href="/groups">Мои группы</Link>
        <h1 className="break-words text-3xl font-semibold">{group.name}</h1>
      </div>
      <section className="space-y-3">
        <h2 className="text-xl font-semibold">Участники</h2>
        <ul className="divide-y rounded-md border bg-white">
          {membersResult.data.map((member) => (
            <li key={member.user_id} className="flex justify-between gap-3 p-4">
              <span className="min-w-0 break-words">{member.profiles?.display_name ?? "Участник"}</span>
              {member.user_id === group.owner_id && <span className="text-sm text-slate-700">Владелец</span>}
            </li>
          ))}
        </ul>
      </section>
      {isOwner && (
        <section className="space-y-3">
          <h2 className="text-xl font-semibold">Приглашения</h2>
          <ActionForm action={createInvite} submit="Создать код на 7 дней">
            <input type="hidden" name="groupId" value={groupId} />
          </ActionForm>
          {invitesResult.data.length > 0 && (
            <ul className="divide-y rounded-md border bg-white">
              {invitesResult.data.map((invite) => {
                const expires = new Date(invite.expires_at);
                return (
                  <li key={invite.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                    <p className="text-sm">
                      {invite.revoked_at ? "Отозвано" : "Действует до"} ·{" "}
                      <time dateTime={invite.expires_at}>{dateFormat.format(expires)} UTC</time>
                    </p>
                    {!invite.revoked_at && (
                      <ActionForm action={revokeInvite} submit="Отозвать">
                        <input type="hidden" name="groupId" value={groupId} />
                        <input type="hidden" name="inviteId" value={invite.id} />
                      </ActionForm>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}
    </main>
  );
}
