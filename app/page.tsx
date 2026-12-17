import Link from "next/link";

export default function Home() {
  return (
    <main className="mx-auto max-w-3xl px-6 py-24 sm:px-10 sm:py-32">
      <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">
        SplitFlow
      </h1>
      <p className="mt-4 max-w-md text-lg leading-relaxed text-slate-700">
        Совместный учёт расходов для семей и друзей. Узнайте, кто сколько
        заплатил и кому нужно вернуть деньги.
      </p>
      <Link href="/groups" className="button mt-6">Мои группы</Link>
    </main>
  );
}
