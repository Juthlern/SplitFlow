import Link from "next/link";
import { signOut } from "@/app/auth/actions";
import { ActionForm } from "@/components/action-form";
import { requireUser } from "@/lib/supabase/auth";
import { createGroup, joinGroup } from "./actions";

export default async function GroupsPage() {
  const { supabase, userId } = await requireUser();
  const [{ data: groups, error: groupsError }, { data: profile, error: profileError }] = await Promise.all([
    supabase.from("groups").select("id, name, owner_id").order("created_at", { ascending: false }),
    supabase.from("profiles").select("display_name").eq("id", userId).single(),
  ]);
  if (groupsError || profileError) throw new Error("Cannot load group list.");

  return (
    <main className="screen max-w-4xl">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="screen-title">Мои группы</h1>
          <p className="mt-1 text-slate-700">{profile.display_name}</p>
        </div>
        <ActionForm action={signOut} submit="Выйти" />
      </header>
      {groups.length > 0 ? (
        <ul className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white">
          {groups.map((group) => (
            <li key={group.id} className="flex items-center justify-between gap-3 p-4">
              <Link className="min-w-0 break-words font-medium text-indigo-700 underline" href={`/groups/${group.id}`}>{group.name}</Link>
              <span className="text-sm text-slate-700">{group.owner_id === userId ? "Владелец" : "Участник"}</span>
            </li>
          ))}
        </ul>
      ) : <p className="panel text-slate-600">У вас пока нет групп.</p>}
      <div className="grid gap-4 sm:grid-cols-2">
        <section className="panel space-y-3">
          <h2 className="text-xl font-semibold">Создать группу</h2>
          <ActionForm action={createGroup} submit="Создать">
            <label>Название<input name="name" required maxLength={80} /></label>
          </ActionForm>
        </section>
        <section className="panel space-y-3">
          <h2 className="text-xl font-semibold">Вступить в группу</h2>
          <ActionForm action={joinGroup} submit="Вступить">
            <label>Код приглашения<input name="code" required maxLength={64} autoComplete="off" /></label>
          </ActionForm>
        </section>
      </div>
    </main>
  );
}
