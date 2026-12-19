import { NextResponse } from "next/server";
import { getAppOrigin, getSupabaseConfig, isGoogleOAuthEnabled } from "../../../lib/supabase/config";
import { createClient } from "../../../lib/supabase/server";

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const code = params.get("code");
  const flowId = params.get("sb_flow_id");
  let signedIn = false;

  if (isGoogleOAuthEnabled() && getSupabaseConfig() && code?.trim() && params.getAll("code").length === 1
      && !params.has("error") && !params.has("error_code") && !params.has("error_description")
      && params.getAll("sb_flow_id").length <= 1
      && (flowId === null || /^[\w-]{8,64}$/.test(flowId))) {
    try {
      const supabase = await createClient();
      const { data, error } = await supabase.auth.exchangeCodeForSession(
        code, flowId ? { flowId } : undefined,
      );
      signedIn = !error && Boolean(data.session);
    } catch {
      // Transport failures and missing/expired PKCE verifiers share a safe notice.
    }
  }

  return NextResponse.redirect(
    new URL(signedIn ? "/groups" : "/login?notice=oauth", getAppOrigin()),
    { headers: { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" } },
  );
}
