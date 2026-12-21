"use client";

import { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { encodePendingInvitation, inviteCodeFromHash, PENDING_INVITE_KEY } from "@/lib/invitations";

function readHashCode() {
  return inviteCodeFromHash(window.location.hash);
}

function subscribeHash(callback: () => void) {
  window.addEventListener("hashchange", callback);
  return () => window.removeEventListener("hashchange", callback);
}

const serverSnapshot = () => null;

export function InvitationLanding() {
  const code = useSyncExternalStore(subscribeHash, readHashCode, serverSnapshot);
  const [storageError, setStorageError] = useState(false);
  const router = useRouter();

  function continueToGroup() {
    if (!code) return;
    try {
      sessionStorage.setItem(PENDING_INVITE_KEY, encodePendingInvitation(code, Date.now()));
    } catch {
      setStorageError(true);
      return;
    }
    // The existing protected /groups route handles both signed-in users and guests.
    router.push("/groups");
  }

  return (
    <section className="panel space-y-4">
      {code ? (
        <>
          <p>Откройте свои группы и подтвердите вступление. Если у вас нет сессии, сначала войдите или зарегистрируйтесь в этой вкладке.</p>
          <p className="text-sm text-slate-600">Ссылка действует только пока приглашение активно. Вступление не происходит автоматически.</p>
          <button type="button" className="button" onClick={continueToGroup}>Продолжить к вступлению</button>
          {storageError && (
            <div role="alert" className="space-y-2 text-sm">
              <p>Не удалось сохранить приглашение в этой вкладке. Скопируйте код вручную и вставьте его в форму вступления после входа.</p>
              <code className="block break-all rounded bg-slate-100 p-2">{code}</code>
              <Link className="text-indigo-700 underline" href="/groups">Перейти к группам</Link>
            </div>
          )}
        </>
      ) : (
        <>
          <p>Откройте полную ссылку от владельца группы или введите код приглашения вручную.</p>
          <Link className="text-indigo-700 underline" href="/groups">Перейти к группам</Link>
        </>
      )}
    </section>
  );
}
