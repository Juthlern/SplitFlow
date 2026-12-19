"use client";

import { useState } from "react";
import { Copy, Check } from "lucide-react";

export function CopyInviteCode({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState(false);

  async function copyCode() {
    setError(false);
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setError(true);
    }
  }

  return (
    <div className="mt-1 flex items-stretch gap-2">
      <code className="min-w-0 flex-1 break-all rounded bg-slate-100 p-2 text-xs leading-5">{code}</code>
      <button
        type="button"
        className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-indigo-700 hover:bg-indigo-50"
        onClick={copyCode}
        aria-label="Скопировать код приглашения"
      >
        {copied ? <Check size={16} aria-hidden /> : <Copy size={16} aria-hidden />}
        <span className="hidden sm:inline">{copied ? "Скопировано" : "Копировать"}</span>
      </button>
      {error && <span className="sr-only" role="alert">Не удалось скопировать код</span>}
    </div>
  );
}
