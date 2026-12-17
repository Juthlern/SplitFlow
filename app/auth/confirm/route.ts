import { NextResponse } from "next/server";
import { getAppOrigin, getSupabaseConfig } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const code = params.get("code");
  const tokenHash = params.get("type") === "email" ? params.get("token_hash") : null;
  let confirmed = false;

  if (getSupabaseConfig() && code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    confirmed = !error;
  } else if (getSupabaseConfig() && tokenHash) {
    const supabase = await createClient();
    const { error } = await supabase.auth.verifyOtp({ type: "email", token_hash: tokenHash });
    confirmed = !error;
  }

  return NextResponse.redirect(
    new URL(confirmed ? "/groups" : "/login?notice=confirmation", getAppOrigin()),
    { headers: { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" } },
  );
}
