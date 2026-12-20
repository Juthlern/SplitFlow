import { AuthForm } from "@/components/auth-form";

export default function RegisterPage() {
  return (
    <main className="mx-auto max-w-md space-y-5 px-6 py-12">
      <h1 className="text-3xl font-semibold">Регистрация</h1>
      <p className="text-sm leading-6 text-slate-600">
        Для закрытого пилота подтверждение email временно не требуется. Используйте отдельный email и сильный пароль, затем сразу переходите в SplitFlow.
      </p>
      <AuthForm register />
    </main>
  );
}
