import { AuthForm } from "@/components/auth-form";

export default function RegisterPage() {
  return (
    <main className="mx-auto max-w-md space-y-5 px-6 py-12">
      <h1 className="text-3xl font-semibold">Регистрация</h1>
      <p className="text-sm leading-6 text-slate-600">
        После регистрации откройте письмо от Supabase и нажмите ссылку подтверждения. Затем вернитесь сюда и войдите по email и паролю.
      </p>
      <AuthForm register />
    </main>
  );
}
