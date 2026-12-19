import { createClient } from '@/lib/supabase/server'
import { untyped } from './db'
import { todayInSingapore } from './time'

export interface TodayTeam {
  id: string
  name: string
  mine: boolean
  inCount: number
  roster: number
  lastInAt: string | null
}

export interface TodayCheckIn {
  playerId: string
  teamId: string
  status: 'present' | 'late'
  method: string
  checkedInAt: string | null
}

type TeamRow = {
  id: string
  name: string
  mainCoachId: string | null
  coachIds: string[] | null
  staffIds: string[] | null
  volunteerIds: string[] | null
}

/**
 * Every team with today's check-in counts. "mine" = the person is the main coach,
 * a coach, staff or volunteer on it (shown first). Coaches and admins can help any team.
 */
export async function getTodayTeams(userId: string) {
  const db = untyped(createClient())
  const today = todayInSingapore()

  const [{ data: teamRows }, { data: rosterRows }, { data: sessions }] = await Promise.all([
    db.from('teams').select('id, name, mainCoachId, coachIds, staffIds, volunteerIds').order('name'),
    db.from('player_teams').select('teamId'),
    db.from('sessions').select('id, team_id').eq('session_date', today).eq('source', 'app').neq('status', 'cancelled').not('team_id', 'is', null),
  ])

  const sessionTeam = new Map(((sessions || []) as { id: string; team_id: string }[]).map((s) => [s.id, s.team_id]))
  let checkIns: TodayCheckIn[] = []
  if (sessionTeam.size > 0) {
    const { data: att } = await db
      .from('session_attendance')
      .select('session_id, player_id, status, method, checked_in_at')
      .in('session_id', [...sessionTeam.keys()])
      .in('status', ['present', 'late'])
    checkIns = ((att || []) as { session_id: string; player_id: string; status: 'present' | 'late'; method: string; checked_in_at: string | null }[]).map(
      (a) => ({
        playerId: a.player_id,
        teamId: sessionTeam.get(a.session_id) || '',
        status: a.status,
        method: a.method,
        checkedInAt: a.checked_in_at,
      })
    )
  }

  const roster = new Map<string, number>()
  for (const r of (rosterRows || []) as { teamId: string }[]) roster.set(r.teamId, (roster.get(r.teamId) || 0) + 1)

  const teams: TodayTeam[] = ((teamRows || []) as TeamRow[]).map((t) => {
    const ins = checkIns.filter((c) => c.teamId === t.id)
    const players = new Set(ins.map((c) => c.playerId))
    const last = ins.map((c) => c.checkedInAt || '').sort().pop() || null
    return {
      id: t.id,
      name: t.name,
      mine:
        t.mainCoachId === userId ||
        (t.coachIds || []).includes(userId) ||
        (t.staffIds || []).includes(userId) ||
        (t.volunteerIds || []).includes(userId),
      inCount: players.size,
      roster: roster.get(t.id) || 0,
      lastInAt: last,
    }
  })

  const totalIn = new Set(checkIns.map((c) => `${c.teamId}:${c.playerId}`)).size
  return { teams, checkIns, totalIn }
}

/** "2 min ago", "1 hr ago". */
export function agoLabel(iso: string | null, now = Date.now()): string {
  if (!iso) return ''
  const mins = Math.max(0, Math.round((now - new Date(iso).getTime()) / 60_000))
  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins} min ago`
  return `${Math.round(mins / 60)} hr ago`
}
