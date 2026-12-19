import "server-only";

import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import type { Database } from "./database.types";
import { getSupabaseConfig } from "./config";
import { withoutProviderTokens } from "./auth-transport";

/**
 * Especially important if using Fluid compute: Don't put this client in a
 * global variable. Always create a new client within each function when using
 * it.
 */
async function createWithHeaders(headers?: Record<string, string>) {
  const config = getSupabaseConfig();
  if (!config) throw new Error("Missing Supabase connection settings.");
  const cookieStore = await cookies();

  return createServerClient<Database>(
    config.url,
    config.key,
    {
      global: { headers, fetch: withoutProviderTokens(config.url) },
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options),
            );
          } catch {
            // The `setAll` method was called from a Server Component.
            // This can be ignored if you have proxy refreshing
            // user sessions.
          }
        },
      },
    },
  );
}

export async function createClient() {
  return createWithHeaders();
}

export async function createAiRuntimeClient() {
  const key = process.env.AI_RUNTIME_KEY;
  return key && /^[0-9a-f]{64}$/.test(key) ? createWithHeaders({ "x-splitflow-ai-key": key }) : null;
}
