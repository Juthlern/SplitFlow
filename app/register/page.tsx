import { AuthForm } from "@/components/auth-form";

export default function RegisterPage() {
  return (
    <main className="mx-auto max-w-md space-y-5 px-6 py-12">
      <h1 className="text-3xl font-semibold">Регистрация</h1>
      <AuthForm register />
    </main>
  );
}
