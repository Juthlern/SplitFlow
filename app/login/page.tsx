import { AuthForm } from "@/components/auth-form";
import { getSupabaseConfig } from "@/lib/supabase/config";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ notice?: string }>;
}) {
  const { notice } = await searchParams;
  return (
    <main className="mx-auto max-w-md space-y-5 px-6 py-12">
      <h1 className="text-3xl font-semibold">Вход в SplitFlow</h1>
      {notice === "confirmation" && (
        <p role="alert">Ссылка подтверждения недействительна или устарела. Проверьте последнее письмо.</p>
      )}
      {notice === "oauth" && (
        <p role="alert">Не удалось войти через Google. Начните вход заново или используйте email и пароль.</p>
      )}
      {!getSupabaseConfig() && <p role="status">Подключение Supabase ещё не настроено.</p>}
      <AuthForm />
    </main>
  );
}
