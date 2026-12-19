import type { untyped } from './db'

export interface SessionToConfirm {
  id: string
  teamName: string
  date: string
  inCount: number
  absentCount: number
}

/**
 * Sessions that ended (absences filled in automatically, migration 027) and wait for
 * the coach's one-tap confirm. Limited to the given teams; newest first.
 */
export async function getSessionsToConfirm(db: ReturnType<typeof untyped>, teamIds: string[], teamNames: Map<string, string>) {
  if (teamIds.length === 0) return []
  const { data: sessions } = await db
    .from('sessions')
    .select('id, team_id, session_date')
    .eq('source', 'app')
    .eq('status', 'closed')
    .in('team_id', teamIds)
    .order('session_date', { ascending: false })
    .limit(10)
  const rows = (sessions || []) as { id: string; team_id: string; session_date: string }[]
  if (rows.length === 0) return []
  const { data: att } = await db
    .from('session_attendance')
    .select('session_id, status')
    .in('session_id', rows.map((r) => r.id))
  const counts = new Map<string, { in: number; absent: number }>()
  for (const a of (att || []) as { session_id: string; status: string }[]) {
    const c = counts.get(a.session_id) || { in: 0, absent: 0 }
    if (a.status === 'present' || a.status === 'late') c.in++
    else if (a.status === 'absent') c.absent++
    counts.set(a.session_id, c)
  }
  return rows.map<SessionToConfirm>((r) => ({
    id: r.id,
    teamName: teamNames.get(r.team_id) || 'Team',
    date: r.session_date,
    inCount: counts.get(r.id)?.in || 0,
    absentCount: counts.get(r.id)?.absent || 0,
  }))
}
