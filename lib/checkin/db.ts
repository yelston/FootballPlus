import type { SupabaseClient } from '@supabase/supabase-js'

/**
 * The generated Database type doesn't know the session tables yet, so these
 * screens use an untyped view of the same client. Row types live in ./types.
 * Regenerate types/database.ts after migrations 020 and 021 to drop this.
 */
export function untyped(client: unknown): SupabaseClient {
  return client as SupabaseClient
}
