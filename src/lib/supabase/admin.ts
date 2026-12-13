import "server-only";
import { createClient } from "@supabase/supabase-js";
import { serviceRoleKey, supabaseAnonKey, supabaseUrl } from "@/lib/env";

/**
 * Service-role client. Bypasses row level security, so only use it in server
 * code after checking permissions yourself.
 */
export function createAdminClient() {
  return createClient(supabaseUrl(), serviceRoleKey(), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/** A client with no cookie storage, used to check a password without creating a browser session. */
export function createStatelessClient() {
  return createClient(supabaseUrl(), supabaseAnonKey(), {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
