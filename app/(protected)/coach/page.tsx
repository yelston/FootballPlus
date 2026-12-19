import Link from 'next/link'
import { redirect } from 'next/navigation'
import { QrCode, Users } from 'lucide-react'
import { getCurrentUser, getUserAssignedTeamIds } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { untyped } from '@/lib/checkin/db'
import { formatTime, todayInSingapore } from '@/lib/checkin/time'
import type { SessionRow } from '@/lib/checkin/types'
import { PageHeading, SessionCard } from '@/components/fp'
import { StartSessionForm } from '@/components/coach/StartSessionForm'
import { openTodaySession } from './actions'

const errors: Record<string, string> = {
  missing: 'Pick a team and both times.',
  times: 'The end time must be after the start time.',
  save: "That didn't save. Check you're listed on the team, then try again.",
}

const typeLabels: Record<SessionRow['type'], string> = {
  training: 'Training',
  study: 'Study',
  match_day: 'Match day',
  stay_session: 'STAY session',
}

export default async function CoachTodayPage({ searchParams }: { searchParams: { error?: string } }) {
  const user = await getCurrentUser()
  if (!user) redirect('/login')

  const supabase = createClient()
  const db = untyped(supabase)

  const { data: allTeams } = await db.from('teams').select('id, name').order('name')
  const teamIds =
    user.role === 'admin'
      ? (allTeams || []).map((t: { id: string }) => t.id)
      : await getUserAssignedTeamIds(user.id)
  const teams = (allTeams || []).filter((t: { id: string }) => teamIds.includes(t.id)) as {
    id: string
    name: string
  }[]
  const teamName = new Map(teams.map((t) => [t.id, t.name]))

  const today = todayInSingapore()
  let sessions: SessionRow[] = []
  const inCount = new Map<string, number>()
  const roster = new Map<string, number>()

  if (teamIds.length > 0) {
    const [{ data }, { data: rosterRows }] = await Promise.all([
      db
        .from('sessions')
        .select('id, team_id, type, session_date, starts_at, ends_at, location, status, checkin_interval_seconds, source')
        .eq('session_date', today)
        .eq('source', 'app')
        .in('team_id', teamIds)
        .neq('status', 'cancelled')
        .order('starts_at'),
      db.from('player_teams').select('teamId').in('teamId', teamIds),
    ])
    sessions = (data || []) as SessionRow[]
    for (const r of (rosterRows || []) as { teamId: string }[]) roster.set(r.teamId, (roster.get(r.teamId) || 0) + 1)

    if (sessions.length > 0) {
      const { data: att } = await db
        .from('session_attendance')
        .select('session_id')
        .in('session_id', sessions.map((s) => s.id))
        .in('status', ['present', 'late'])
      for (const a of (att || []) as { session_id: string }[]) inCount.set(a.session_id, (inCount.get(a.session_id) || 0) + 1)
    }
  }

  let waitingFamilies = 0
  if (teamIds.length > 0) {
    const { count } = await db
      .from('family_links')
      .select('id', { count: 'exact', head: true })
      .eq('status', 'pending')
      .in('team_id', teamIds)
    waitingFamilies = count || 0
  }

  const now = Date.now()

  return (
    <div className="mx-auto max-w-xl space-y-6 pb-24">
      <PageHeading title="Today" subtitle="Show the QR. Players scan and they’re in." />

      {teams.length === 0 ? (
        <p className="rounded-card bg-card p-4 text-[15px] text-fp-ink-2">
          You&apos;re not listed on any team yet. Ask an admin to add you as a coach, volunteer or team manager.
        </p>
      ) : (
        <>
          <Link
            href="/coach/qr"
            className="flex h-14 w-full items-center justify-center gap-2 rounded-xl bg-primary text-base font-semibold text-primary-foreground hover:bg-primary/90"
          >
            <QrCode className="h-5 w-5" /> Show check-in QR
          </Link>

          <Link
            href="/coach/families"
            className="flex min-h-[56px] items-center justify-between gap-3 rounded-card bg-card px-4 py-3"
          >
            <span className="flex items-center gap-3 text-[15px] font-semibold text-fp-ink">
              <Users className="h-5 w-5 text-fp-ink-2" /> Families and team codes
            </span>
            {waitingFamilies > 0 ? (
              <span className="rounded-full bg-fp-red-press px-2.5 py-1 text-xs font-bold text-white">
                {waitingFamilies} waiting
              </span>
            ) : (
              <span className="text-sm text-fp-ink-3">None waiting</span>
            )}
          </Link>

          <section className="space-y-3">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-fp-ink-3">Your teams today</h2>
            <ul className="space-y-3">
              {teams.map((t) => {
                const teamSessions = sessions.filter((x) => x.team_id === t.id)
                if (teamSessions.length === 0) {
                  return (
                    <li key={t.id} className="flex items-center justify-between gap-3 rounded-card bg-card px-4 py-3">
                      <div className="min-w-0">
                        <p className="truncate text-[15px] font-semibold text-fp-ink">{t.name}</p>
                        <p className="text-sm text-fp-ink-3">No one checked in yet</p>
                      </div>
                      <form action={openTodaySession}>
                        <input type="hidden" name="teamId" value={t.id} />
                        <button className="h-10 shrink-0 rounded-xl border border-fp-line px-3 text-sm font-semibold text-fp-ink hover:bg-fp-page">
                          Tick in by hand
                        </button>
                      </form>
                    </li>
                  )
                }
                return teamSessions.map((x) => (
                  <li key={x.id}>
                    <SessionCard
                      team={t.name}
                      kind={typeLabels[x.type]}
                      time={x.ends_at ? `${formatTime(x.starts_at)} – ${formatTime(x.ends_at)}` : `From ${formatTime(x.starts_at)}`}
                      venue={x.location || 'Checked in by QR'}
                      checkedIn={inCount.get(x.id) || 0}
                      expected={roster.get(t.id) || 0}
                      live={x.status === 'open' && (!x.ends_at || now <= new Date(x.ends_at).getTime())}
                      href={`/coach/session/${x.id}`}
                    />
                  </li>
                ))
              })}
            </ul>
          </section>

          {searchParams.error && errors[searchParams.error] && (
            <p className="rounded-xl bg-status-absent-bg px-3 py-2 text-sm font-semibold text-status-absent">
              {errors[searchParams.error]}
            </p>
          )}

          {/* Optional: only needed to set times ahead (e.g. for late marking). */}
          <details className="rounded-card bg-card p-4">
            <summary className="cursor-pointer text-sm font-semibold text-fp-ink-2">Plan a session with set times (optional)</summary>
            <p className="mt-2 text-sm text-fp-ink-2">
              Not needed for check-in: the first scan starts today&apos;s session. Set times only if you want late
              marking. Check-in then closes when the session ends.
            </p>
            <StartSessionForm teams={teams} />
          </details>
        </>
      )}
    </div>
  )
}
