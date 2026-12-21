"use client";

import { useEffect, useState } from "react";
import { Copy, Check } from "lucide-react";
import { invitationLink } from "@/lib/invitations";

export function CopyInviteCode({ code }: { code: string }) {
  const [copied, setCopied] = useState<"code" | "link" | null>(null);
  const [fallback, setFallback] = useState<{ kind: "code" | "link"; value: string } | null>(null);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(null), 1800);
    return () => window.clearTimeout(timer);
  }, [copied]);

  async function copy(kind: "code" | "link") {
    const value = kind === "link" ? invitationLink(window.location.origin, code) : code;
    setCopied(null);
    setFallback(null);
    try {
      await navigator.clipboard.writeText(value);
      setCopied(kind);
    } catch {
      setFallback({ kind, value });
    }
  }

  return (
    <div className="mt-1 space-y-2">
      <code className="block break-all rounded bg-slate-100 p-2 text-xs leading-5">{code}</code>
      <div className="flex flex-wrap gap-2">
        {(["link", "code"] as const).map((kind) => (
          <button key={kind} type="button"
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-indigo-700 hover:bg-indigo-50"
            onClick={() => copy(kind)}
            aria-label={copied === kind ? (kind === "link" ? "Ссылка скопирована" : "Код скопирован") : (kind === "link" ? "Скопировать ссылку" : "Скопировать код")}>
            {copied === kind ? <Check size={16} aria-hidden /> : <Copy size={16} aria-hidden />}
            {copied === kind ? "Скопировано" : kind === "link" ? "Скопировать ссылку" : "Скопировать код"}
          </button>
        ))}
      </div>
      {fallback && (
        <div role="alert" className="space-y-1 text-sm text-red-800">
          <p>Не удалось скопировать {fallback.kind === "link" ? "ссылку" : "код"}. Скопируйте вручную:</p>
          <code className="block break-all rounded bg-slate-100 p-2 text-slate-900">{fallback.value}</code>
        </div>
      )}
    </div>
  );
}
