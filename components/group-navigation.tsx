"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ArrowLeftRight, ChartNoAxesCombined, LayoutDashboard, ReceiptText, UsersRound } from "lucide-react";

const links = [
  { path: "", label: "Обзор", Icon: LayoutDashboard },
  { path: "/expenses", label: "Расходы", Icon: ReceiptText },
  { path: "/debts", label: "Долги", Icon: ArrowLeftRight },
  { path: "/manage", label: "Группа", Icon: UsersRound },
  { path: "/insights", label: "AI", Icon: ChartNoAxesCombined },
];

export function GroupNavigation({ groupId, groups }: {
  groupId: string;
  groups: { id: string; name: string }[];
}) {
  const pathname = usePathname();
  const router = useRouter();
  const base = `/groups/${groupId}`;
  const section = links.find(({ path }) => path && pathname.startsWith(base + path))?.path ?? "";

  return (
    <aside className="space-y-5 border-b border-slate-200/80 bg-white/90 px-4 pb-3 pt-4 backdrop-blur sm:px-7 lg:sticky lg:top-0 lg:h-screen lg:border-b-0 lg:border-r lg:px-6 lg:py-7">
      <Link href="/groups" className="inline-flex items-center gap-2 text-xl font-black tracking-[-0.03em] text-slate-950">
        <span className="grid size-9 place-items-center rounded-xl bg-slate-950 text-white shadow-lg shadow-indigo-900/10"><ArrowLeftRight size={17} aria-hidden /></span>
        SplitFlow
      </Link>
      <label className="block text-xs font-bold uppercase tracking-[0.12em] text-slate-500">
        Текущая группа
        <select className="field mt-1.5" value={groupId}
          onChange={(event) => router.push(`/groups/${event.target.value}${section}`)}>
          {groups.map((group) => <option key={group.id} value={group.id}>{group.name}</option>)}
        </select>
      </label>
      <nav aria-label="Разделы группы" className="grid grid-cols-5 gap-1 lg:grid-cols-1">
        {links.map(({ path, label, Icon }) => (
          <Link key={path} href={base + path} aria-current={section === path ? "page" : undefined}
            className="flex min-h-11 flex-col items-center justify-center gap-1 rounded-xl px-1 text-[11px] font-semibold text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 aria-[current=page]:bg-indigo-50 aria-[current=page]:text-indigo-700 lg:flex-row lg:justify-start lg:gap-3 lg:px-3 lg:text-sm">
            <Icon size={18} aria-hidden />{label}
          </Link>
        ))}
      </nav>
      <Link href="/groups" className="hidden px-3 text-sm text-indigo-700 underline lg:inline-block">Все группы</Link>
    </aside>
  );
}
