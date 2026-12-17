const whole = new Intl.NumberFormat("ru-RU");

export function parseRubles(input: string): number | null {
  const match = /^(\d{1,16})(?:[,.](\d{1,2}))?$/.exec(input.trim());
  if (!match) return null;
  const minor = BigInt(match[1]) * 100n + BigInt((match[2] ?? "").padEnd(2, "0"));
  return minor > 0n && minor <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(minor) : null;
}

export function editRubles(minor: number): string {
  const amount = BigInt(minor);
  return `${amount / 100n},${(amount % 100n).toString().padStart(2, "0")}`;
}

export function money(minor: number | bigint): string {
  const amount = BigInt(minor);
  const absolute = amount < 0n ? -amount : amount;
  return `${amount < 0n ? "−" : ""}${whole.format(absolute / 100n)},${(absolute % 100n).toString().padStart(2, "0")} ₽`;
}
