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
  const counts = new Map<string, { inCount: number; roster: number }>()

  if (teamIds.length > 0) {
    const { data } = await db
      .from('sessions')
      .select('id, team_id, type, session_date, starts_at, ends_at, location, status, checkin_interval_seconds, source')
      .eq('session_date', today)
      .eq('source', 'app')
      .in('team_id', teamIds)
      .neq('status', 'cancelled')
      .order('starts_at')
    sessions = (data || []) as SessionRow[]

    if (sessions.length > 0) {
      const [{ data: att }, { data: roster }] = await Promise.all([
        db
          .from('session_attendance')
          .select('session_id, status')
          .in('session_id', sessions.map((s) => s.id))
          .in('status', ['present', 'late']),
        db.from('player_teams').select('teamId').in('teamId', [...new Set(sessions.map((s) => s.team_id))]),
      ])
      for (const s of sessions) {
        counts.set(s.id, {
          inCount: (att || []).filter((a: { session_id: string }) => a.session_id === s.id).length,
          roster: (roster || []).filter((r: { teamId: string }) => r.teamId === s.team_id).length,
        })
      }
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
      <PageHeading title="Today" subtitle="Your sessions and check-in" />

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

          {sessions.length > 0 ? (
            <ul className="space-y-3">
              {sessions.map((s) => {
                const c = counts.get(s.id)
                const live =
                  s.status === 'open' &&
                  !!s.starts_at &&
                  !!s.ends_at &&
                  now >= new Date(s.starts_at).getTime() - 30 * 60_000 &&
                  now <= new Date(s.ends_at).getTime()
                return (
                  <li key={s.id}>
                    <SessionCard
                      team={teamName.get(s.team_id || '') || 'Team'}
                      kind={s.status === 'confirmed' ? `${typeLabels[s.type]} · Confirmed` : typeLabels[s.type]}
                      time={formatTime(s.starts_at)}
                      venue={s.location || 'No venue set'}
                      checkedIn={c?.inCount}
                      expected={c?.roster}
                      live={live}
                      href={`/coach/session/${s.id}`}
                    />
                  </li>
                )
              })}
            </ul>
          ) : (
            <p className="rounded-card bg-card p-4 text-[15px] text-fp-ink-2">No sessions yet today.</p>
          )}

          <section className="rounded-card bg-card p-4">
            <h2 className="text-lg font-bold text-fp-ink">Start a session</h2>
            <p className="mt-1 text-sm text-fp-ink-2">
              Check-in opens 30 minutes before the start and closes when the session ends.
            </p>
            {searchParams.error && errors[searchParams.error] && (
              <p className="mt-3 rounded-xl bg-status-absent-bg px-3 py-2 text-sm font-semibold text-status-absent">
                {errors[searchParams.error]}
              </p>
            )}
            <StartSessionForm teams={teams} />
          </section>
        </>
      )}
    </div>
  )
}
