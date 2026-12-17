"use client";

export default function GroupsError({ reset }: { reset: () => void }) {
  return (
    <main className="mx-auto max-w-md space-y-4 px-6 py-12">
      <h1 className="text-2xl font-semibold">Не удалось загрузить данные группы</h1>
      <button className="button" onClick={reset}>Повторить</button>
    </main>
  );
}
