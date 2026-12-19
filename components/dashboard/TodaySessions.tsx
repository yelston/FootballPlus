import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import { untyped } from '@/lib/checkin/db'
import { formatTime, todayInSingapore } from '@/lib/checkin/time'
import type { SessionRow } from '@/lib/checkin/types'
import { cn } from '@/lib/utils'

const typeLabels: Record<SessionRow['type'], string> = {
  training: 'Training',
  study: 'Study time',
  match_day: 'Match day',
  stay_session: 'STAY session',
}

function statusOf(s: SessionRow, now: number): { label: string; className: string } {
  const ended = s.ends_at && new Date(s.ends_at).getTime() < now
  if (s.status === 'confirmed' || ended) return { label: 'Finished', className: 'bg-secondary text-fp-ink-2' }
  const started = !s.starts_at || new Date(s.starts_at).getTime() - 30 * 60_000 <= now
  if (started) return { label: 'Open', className: 'bg-status-present-bg text-status-present' }
  return { label: 'Scheduled', className: 'bg-secondary text-fp-ink-2' }
}

/** Design "Today's sessions" table: every app session today for the teams this person can see. */
export async function TodaySessions({ teamIds }: { teamIds: string[] | 'all' }) {
  const db = untyped(createClient())
  let q = db
    .from('sessions')
    .select('id, team_id, type, session_date, starts_at, ends_at, location, status, checkin_interval_seconds, source')
    .eq('session_date', todayInSingapore())
    .eq('source', 'app')
    .neq('status', 'cancelled')
    .not('team_id', 'is', null) // Champions study time (no team) stays private to mentors and admins
    .order('starts_at')
  if (teamIds !== 'all') {
    if (teamIds.length === 0) return null
    q = q.in('team_id', teamIds)
  }
  const { data } = await q
  const sessions = (data || []) as SessionRow[]

  const teamIdList = [...new Set(sessions.map((s) => s.team_id).filter(Boolean))] as string[]
  const [{ data: teams }, { data: att }, { data: roster }] = sessions.length
    ? await Promise.all([
        db.from('teams').select('id, name').in('id', teamIdList),
        db.from('session_attendance').select('session_id').in('session_id', sessions.map((s) => s.id)).in('status', ['present', 'late']),
        db.from('player_teams').select('teamId').in('teamId', teamIdList),
      ])
    : [{ data: [] }, { data: [] }, { data: [] }]
  const teamName = new Map(((teams || []) as { id: string; name: string }[]).map((t) => [t.id, t.name]))
  const now = Date.now()

  return (
    <section className="rounded-card bg-card pb-2 pt-5">
      <div className="mb-3 flex items-center justify-between px-5">
        <h2 className="text-[17px] font-bold text-fp-ink">Today&apos;s sessions</h2>
        <Link href="/coach" className="text-sm font-semibold text-fp-red-dark hover:underline">
          Check-in
        </Link>
      </div>
      {sessions.length === 0 ? (
        <p className="px-5 pb-3 text-sm text-fp-ink-2">No sessions yet today. Coaches start them from Check-in.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] border-collapse text-sm">
            <thead>
              <tr className="text-left text-xs uppercase tracking-[0.04em] text-fp-ink-2">
                {['Team', 'Type', 'Time', 'Checked in', 'Status'].map((h) => (
                  <th key={h} className="px-5 py-2 font-semibold">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sessions.map((s) => {
                const st = statusOf(s, now)
                const inCount = ((att || []) as { session_id: string }[]).filter((a) => a.session_id === s.id).length
                const total = ((roster || []) as { teamId: string }[]).filter((r) => r.teamId === s.team_id).length
                return (
                  <tr key={s.id} className="border-t border-[#EDEDED]">
                    <td className="px-5 py-3.5 font-semibold">
                      <Link href={`/coach/session/${s.id}`} className="hover:underline">
                        {teamName.get(s.team_id || '') || 'Team'}
                      </Link>
                    </td>
                    <td className="px-5 py-3.5">{typeLabels[s.type]}</td>
                    <td className="px-5 py-3.5">{formatTime(s.starts_at)}</td>
                    <td className="px-5 py-3.5">
                      {inCount} / {total}
                    </td>
                    <td className="px-5 py-3.5">
                      <span className={cn('rounded-full px-2.5 py-1 text-xs font-semibold', st.className)}>{st.label}</span>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
