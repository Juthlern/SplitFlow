import Link from "next/link";
import { signOut } from "@/app/auth/actions";
import { ActionForm } from "@/components/action-form";
import { requireUser } from "@/lib/supabase/auth";
import { createGroup } from "./actions";
import { JoinGroupForm } from "@/components/join-group-form";

export default async function GroupsPage() {
  const { supabase, userId } = await requireUser();
  const [{ data: groups, error: groupsError }, { data: profile, error: profileError }] = await Promise.all([
    supabase.from("groups").select("id, name, owner_id").order("created_at", { ascending: false }),
    supabase.from("profiles").select("display_name").eq("id", userId).single(),
  ]);
  if (groupsError || profileError) throw new Error("Cannot load group list.");

  return (
    <main className="screen max-w-5xl">
      <header className="relative z-10 flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="eyebrow">SplitFlow</p>
          <h1 className="screen-title mt-2">Мои группы</h1>
          <p className="mt-1 text-slate-700">{profile.display_name}</p>
        </div>
        <div className="shrink-0"><ActionForm action={signOut} submit="Выйти" /></div>
      </header>
      {groups.length > 0 ? (
        <ul className="grid gap-3 sm:grid-cols-2">
          {groups.map((group) => (
            <li key={group.id} className="min-w-0">
              <Link className="group block rounded-3xl border border-slate-200/80 bg-white p-5 shadow-sm transition hover:border-indigo-300 hover:shadow-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600" href={`/groups/${group.id}`}>
                <span className="flex min-w-0 items-center justify-between gap-3 text-lg font-bold text-slate-900"><span className="min-w-0 break-words">{group.name}</span><span aria-hidden className="text-indigo-600 transition group-hover:translate-x-1">→</span></span>
                <span className="mt-3 inline-flex rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600">{group.owner_id === userId ? "Владелец" : "Участник"}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : <p className="panel text-slate-600">У вас пока нет групп.</p>}
      <div className="grid gap-4 sm:grid-cols-2">
        <section className="panel space-y-3">
          <h2 className="text-xl font-bold tracking-tight">Создать группу</h2>
          <ActionForm action={createGroup} submit="Создать">
            <label>Название<input name="name" required maxLength={80} /></label>
          </ActionForm>
        </section>
        <section className="panel space-y-3">
          <h2 className="text-xl font-bold tracking-tight">Вступить в группу</h2>
          <JoinGroupForm />
        </section>
      </div>
    </main>
  );
}
