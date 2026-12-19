"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import type { FormState } from "@/lib/forms";
import { getAppOrigin, getSupabaseConfig, isGoogleOAuthEnabled } from "../../lib/supabase/config";
import { createClient } from "../../lib/supabase/server";

const credentials = z.object({
  email: z.string().trim().max(254).pipe(z.email()),
  password: z.string().min(1).max(256),
});

const registration = credentials.extend({
  displayName: z.string().trim().min(1).max(80),
  password: z.string().min(8).max(72).refine(
    (value) => new TextEncoder().encode(value).length <= 72,
  ),
});

const errorMessages: Record<string, string> = {
  invalid_credentials: "Проверьте email и пароль.",
  email_address_invalid: "Этот email не принимается. Проверьте адрес.",
  email_not_confirmed: "Подтвердите email по ссылке из письма.",
  email_address_not_authorized: "Почтовый сервис проекта сейчас не может отправить письмо на этот адрес.",
  over_email_send_rate_limit: "Достигнут лимит отправки писем. Повторите попытку позже.",
  over_request_rate_limit: "Слишком много попыток. Повторите позже.",
  weak_password: "Выберите более надёжный пароль.",
};

function authError(code?: string): FormState {
  return { error: code && Object.hasOwn(errorMessages, code)
    ? errorMessages[code]
    : `Не удалось выполнить запрос${code ? ` (код: ${code})` : ""}. Проверьте настройки Supabase и повторите попытку.` };
}

function connectionError(): FormState {
  return { error: "Не удалось связаться с сервером авторизации. Проверьте интернет и настройки Supabase." };
}

export async function signIn(_state: FormState, formData: FormData): Promise<FormState> {
  if (!getSupabaseConfig()) return { error: "Подключение Supabase ещё не настроено." };
  const input = credentials.safeParse(Object.fromEntries(formData));
  if (!input.success) return { error: "Укажите корректный email и пароль." };

  let authErrorResult;
  try {
    const supabase = await createClient();
    authErrorResult = await supabase.auth.signInWithPassword(input.data);
  } catch {
    return connectionError();
  }
  if (authErrorResult.error) return authError(authErrorResult.error.code);
  redirect("/groups");
}

export async function signUp(_state: FormState, formData: FormData): Promise<FormState> {
  if (!getSupabaseConfig()) return { error: "Подключение Supabase ещё не настроено." };
  const input = registration.safeParse(Object.fromEntries(formData));
  if (!input.success) return { error: "Укажите имя, корректный email и пароль длиной от 8 символов." };

  const { email, password, displayName } = input.data;
  let result;
  try {
    const supabase = await createClient();
    result = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: { display_name: displayName },
        emailRedirectTo: new URL("/auth/confirm", getAppOrigin()).toString(),
      },
    });
  } catch {
    return connectionError();
  }
  if (result.error && result.error.code !== "user_already_exists") return authError(result.error.code);
  if (result.data.session) redirect("/groups");
  return { message: "Регистрация почти завершена. Откройте письмо от Supabase, нажмите ссылку подтверждения и затем войдите в SplitFlow. Если письма нет, проверьте папку «Спам»." };
}

export async function signInWithGoogle(): Promise<FormState> {
  if (!isGoogleOAuthEnabled()) return { error: "Вход через Google пока недоступен. Используйте email и пароль." };
  const config = getSupabaseConfig();
  if (!config) return { error: "Подключение Supabase ещё не настроено." };
  const failure = { error: "Не удалось начать вход через Google. Попробуйте позже." };
  let authorizationUrl: URL;
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: new URL("/auth/callback", getAppOrigin()).toString(),
        scopes: "openid email profile",
        queryParams: { access_type: "online" },
      },
    });
    if (error || !data.url) return failure;
    authorizationUrl = new URL(data.url);
    const endpoint = new URL("/auth/v1/authorize", config.url);
    if (authorizationUrl.origin !== endpoint.origin || authorizationUrl.pathname !== endpoint.pathname) {
      return failure;
    }
  } catch {
    return failure;
  }
  redirect(authorizationUrl.toString());
}

export async function signOut(): Promise<FormState> {
  const supabase = await createClient();
  const { error } = await supabase.auth.signOut({ scope: "local" });
  if (error) return authError(error.code);
  redirect("/login");
}
