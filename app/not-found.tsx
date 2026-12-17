import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto max-w-md space-y-4 px-6 py-12">
      <h1 className="text-2xl font-semibold">Страница не найдена</h1>
      <Link href="/groups" className="text-sm underline">Мои группы</Link>
    </main>
  );
}
