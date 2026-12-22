"use client";

import { useActionState, type ReactNode } from "react";
import type { FormState } from "@/lib/forms";
import { CopyInviteCode } from "@/components/copy-invite-code";

export function ActionForm({
  action,
  submit,
  children,
  disabled = false,
}: {
  action: (state: FormState, data: FormData) => Promise<FormState>;
  submit: string;
  children?: ReactNode;
  disabled?: boolean;
}) {
  const [state, formAction, pending] = useActionState(action, {});

  return (
    <form action={formAction} className="space-y-3">
      {children}
      <button className="button" disabled={pending || disabled}>{pending ? "Подождите…" : submit}</button>
      {state.error && <p role="alert" className="text-sm text-red-800">{state.error}</p>}
      {state.message && <p role="status" className="text-sm">{state.message}</p>}
      {state.inviteCode && (
        <div role="status" className="text-sm">
          <p>Скопируйте ссылку или код приглашения. Они показываются один раз.</p>
          <CopyInviteCode key={state.inviteCode} code={state.inviteCode} />
        </div>
      )}
    </form>
  );
}
