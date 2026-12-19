export function getSupabaseConfig() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  return url && key ? { url, key } : null;
}

export function getAppOrigin() {
  return process.env.APP_ORIGIN || "http://localhost:3000";
}

export function isAllowedAppOrigin(origin: string | null) {
  return origin === null || origin === new URL(getAppOrigin()).origin;
}
