import Link from "next/link";
import { ActionForm } from "./action-form";
import { signIn, signInWithGoogle, signUp } from "@/app/auth/actions";
import { isGoogleOAuthEnabled } from "@/lib/supabase/config";

export function AuthForm({ register = false }: { register?: boolean }) {
  return (
    <>
      {isGoogleOAuthEnabled() && (
        <>
          <ActionForm action={signInWithGoogle} submit="Продолжить с Google" />
          <p className="text-sm text-slate-600">Или используйте email и пароль</p>
        </>
      )}
      <ActionForm action={register ? signUp : signIn} submit={register ? "Зарегистрироваться" : "Войти"}>
        {register && (
          <label>
            Имя
            <input name="displayName" autoComplete="nickname" required maxLength={80} />
          </label>
        )}
        <label>
          Email
          <input name="email" type="email" autoComplete="email" required maxLength={254} />
        </label>
        <label>
          Пароль
          <input name="password" type="password" required
            autoComplete={register ? "new-password" : "current-password"}
            minLength={register ? 8 : undefined} maxLength={register ? 72 : 256} />
        </label>
      </ActionForm>
      <Link className="text-sm underline" href={register ? "/login" : "/register"}>
        {register ? "Уже есть аккаунт" : "Создать аккаунт"}
      </Link>
    </>
  );
}
