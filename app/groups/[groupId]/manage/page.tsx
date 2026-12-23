import { ActionForm } from "@/components/action-form";
import { invitationStatus } from "@/lib/invitations";
import { getGroup } from "@/lib/supabase/ledger";
import { createInvite, revokeInvite } from "../../actions";

const inviteStatusLabels = { active: "Действует", expired: "Истёк срок", revoked: "Отозвано" };

const dateFormat = new Intl.DateTimeFormat("ru-RU", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "UTC",
});

export default async function GroupPage({ params }: { params: Promise<{ groupId: string }> }) {
  const { groupId } = await params;
  const { supabase, userId, group } = await getGroup(groupId);

  const isOwner = group.owner_id === userId;
  const [membersResult, invitesResult] = await Promise.all([
    supabase.from("group_members").select("user_id, profiles(display_name)").eq("group_id", groupId).order("joined_at"),
    isOwner
      ? supabase.from("invites").select("id, expires_at, revoked_at").eq("group_id", groupId).order("created_at", { ascending: false })
      : { data: [], error: null },
  ]);
  if (membersResult.error || invitesResult.error) throw new Error("Cannot load group details.");

  return (
    <div className="screen">
      <div className="space-y-2">
        <h1 className="screen-title">Управление группой</h1>
        <p className="break-words text-slate-700">{group.name}</p>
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
          <p className="text-sm text-slate-600">Приглашение многоразовое и действует 7 дней. Любой, кому передали действующий код или ссылку, может вступить в группу. Отзыв запрещает новые вступления, но не удаляет уже вступивших участников.</p>
          <ActionForm action={createInvite} submit="Создать приглашение на 7 дней">
            <input type="hidden" name="groupId" value={groupId} />
          </ActionForm>
          {invitesResult.data.length > 0 && (
            <ul className="divide-y rounded-md border bg-white">
              {invitesResult.data.map((invite) => {
                const expires = new Date(invite.expires_at);
                const status = invitationStatus(invite.expires_at, invite.revoked_at);
                return (
                  <li key={invite.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                    <div className="min-w-0 space-y-1 text-sm">
                      <p className={status === "active" ? "font-medium text-emerald-800" : "font-medium text-slate-600"}>{inviteStatusLabels[status]} · Многоразовое</p>
                      <p className="text-slate-600">Срок действия до <time dateTime={invite.expires_at}>{dateFormat.format(expires)} UTC</time></p>
                    </div>
                    {status === "active" && (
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
    </div>
  );
}
