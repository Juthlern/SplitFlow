"use client";

import { useActionState, useState, useSyncExternalStore } from "react";
import { joinGroup } from "@/app/groups/actions";
import { decodePendingInvitation, PENDING_INVITE_KEY } from "@/lib/invitations";

function readPendingCode() {
  try {
    return decodePendingInvitation(sessionStorage.getItem(PENDING_INVITE_KEY), Date.now());
  } catch {
    return null;
  }
}

function clearPendingCode() {
  try {
    sessionStorage.removeItem(PENDING_INVITE_KEY);
  } catch {
    // The manual form remains usable if browser storage is disabled.
  }
}

function subscribeStorage(callback: () => void) {
  window.addEventListener("storage", callback);
  return () => window.removeEventListener("storage", callback);
}

const serverSnapshot = () => null;

export function JoinGroupForm() {
  const storedCode = useSyncExternalStore(subscribeStorage, readPendingCode, serverSnapshot);
  const [edited, setEdited] = useState<string | null>(null);
  const [state, action, pending] = useActionState(joinGroup, {});
  const code = edited ?? storedCode ?? "";

  function submitPending() {
    // Keep the controlled value if the server rejects an expired/revoked link.
    setEdited(code);
    clearPendingCode();
  }

  return (
    <form action={action} onSubmit={submitPending} className="space-y-3">
      {storedCode && edited === null && (
        <div className="space-y-1 rounded-lg bg-indigo-50 p-3 text-sm text-indigo-900">
          <p role="status">Код подставлен из ссылки. Подтвердите вступление.</p>
          <button type="button" className="underline" onClick={() => { clearPendingCode(); setEdited(""); }}>Очистить приглашение</button>
        </div>
      )}
      <label>Код приглашения<input name="code" required maxLength={64} autoComplete="off"
        value={code} onChange={(event) => { clearPendingCode(); setEdited(event.target.value); }} /></label>
      <button className="button" disabled={pending}>{pending ? "Подождите…" : "Вступить"}</button>
      {state.error && <p role="alert" className="text-sm text-red-800">{state.error}</p>}
    </form>
  );
}
