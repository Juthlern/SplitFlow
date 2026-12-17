export default function LoadingGroup() {
  return (
    <section className="screen" aria-busy="true">
      <p role="status" className="panel text-sm text-slate-600">Загружаем данные группы…</p>
    </section>
  );
}
