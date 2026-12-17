import { redirect } from "next/navigation";
import { getSupabaseConfig } from "./config";
import { createClient } from "./server";

export async function requireUser() {
  if (!getSupabaseConfig()) redirect("/login");
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims.sub;
  if (!userId) redirect("/login");
  return { supabase, userId };
}
