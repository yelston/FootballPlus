import type { untyped } from './db'

export interface FollowUp {
  id: string
  playerId: string
  playerName: string
  teamName: string
  missedCount: number
  lastDate: string | null
  /** 'low_wellbeing' (041): a 1 or 2 at check-in. */
  kind: 'missed_sessions' | 'low_wellbeing' | 'wemwbs'
  score: number | null
  createdAt: string
}

/**
 * Open follow-ups: missed 2 sessions in a row (028) and a low wellbeing answer (041). RLS already limits
 * the rows: the player's mentor, the team's staff, or an admin (who sees them all).
 */
export async function getOpenFollowUps(db: ReturnType<typeof untyped>, teamNames: Map<string, string>) {
  const { data } = await db
    .from('player_alerts')
    .select('*')
    .eq('status', 'open')
    .order('created_at', { ascending: false })
    .limit(20)
  const rows = (data || []) as {
    id: string
    player_id: string
    team_id: string | null
    missed_count: number
    last_missed_session_id: string | null
    kind?: 'missed_sessions' | 'low_wellbeing' | 'wemwbs'
    wellbeing_score?: number | null
    created_at: string
  }[]
  if (rows.length === 0) return []

  const sessionIds = rows.map((r) => r.last_missed_session_id).filter((x): x is string => !!x)
  const [{ data: players }, { data: sessions }] = await Promise.all([
    db.from('players').select('id, firstName, lastName, preferredName').in('id', rows.map((r) => r.player_id)),
    sessionIds.length
      ? db.from('sessions').select('id, session_date').in('id', sessionIds)
      : Promise.resolve({ data: [] as { id: string; session_date: string }[] }),
  ])
  const names = new Map(
    ((players || []) as { id: string; firstName: string; lastName: string; preferredName: string | null }[]).map((p) => [
      p.id,
      `${p.preferredName || p.firstName} ${p.lastName}`.trim(),
    ])
  )
  const dates = new Map(((sessions || []) as { id: string; session_date: string }[]).map((s) => [s.id, s.session_date]))

  return rows.map<FollowUp>((r) => ({
    id: r.id,
    playerId: r.player_id,
    playerName: names.get(r.player_id) || 'Player',
    teamName: (r.team_id && teamNames.get(r.team_id)) || (r.kind === 'low_wellbeing' && !r.team_id ? 'Study time' : 'Team'),
    missedCount: r.missed_count,
    lastDate: r.last_missed_session_id ? dates.get(r.last_missed_session_id) || null : null,
    kind: r.kind || 'missed_sessions',
    score: r.wellbeing_score ?? null,
    createdAt: r.created_at,
  }))
}
