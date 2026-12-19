import type { untyped } from './db'
import { todayInSingapore } from './time'

export type InRow = { player_id: string; method: string; checked_in_at: string | null; session_id: string }

/** Today's check-ins for one team, across its app sessions today. */
export async function loadTeamIns(db: ReturnType<typeof untyped>, teamId: string): Promise<InRow[] | null> {
  const { data, error } = await db
    .from('session_attendance')
    .select('player_id, method, checked_in_at, session_id, sessions!inner(team_id, session_date, source, status)')
    .eq('sessions.team_id', teamId)
    .eq('sessions.session_date', todayInSingapore())
    .eq('sessions.source', 'app')
    .neq('sessions.status', 'cancelled')
    .in('status', ['present', 'late'])
  if (error) return null
  return ((data || []) as unknown as InRow[]).map(({ player_id, method, checked_in_at, session_id }) => ({
    player_id,
    method,
    checked_in_at,
    session_id,
  }))
}
