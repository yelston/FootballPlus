import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { ChevronLeft } from 'lucide-react'
import { getCurrentUser } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { untyped } from '@/lib/checkin/db'
import { formatTime } from '@/lib/checkin/time'
import type { RosterPlayer, SessionAttendanceRow, SessionRow } from '@/lib/checkin/types'
import { SessionLive } from '@/components/coach/SessionLive'

export default async function CoachSessionPage({ params }: { params: { id: string } }) {
  const user = await getCurrentUser()
  if (!user) redirect('/login')

  const db = untyped(createClient())

  const { data: session } = await db
    .from('sessions')
    .select('id, team_id, type, session_date, starts_at, ends_at, location, status, checkin_interval_seconds, source')
    .eq('id', params.id)
    .maybeSingle()
  if (!session) notFound()
  const s = session as SessionRow

  const [{ data: team }, { data: links }, { data: attendance }] = await Promise.all([
    s.team_id ? db.from('teams').select('id, name').eq('id', s.team_id).maybeSingle() : Promise.resolve({ data: null }),
    s.team_id
      ? db.from('player_teams').select('players(id, firstName, lastName, preferredName)').eq('teamId', s.team_id)
      : Promise.resolve({ data: [] }),
    db
      .from('session_attendance')
      .select('id, session_id, player_id, status, reason, reason_note, method, checked_in_at')
      .eq('session_id', s.id),
  ])

  const roster = ((links || []) as { players: RosterPlayer | RosterPlayer[] | null }[])
    .flatMap((l) => (Array.isArray(l.players) ? l.players : l.players ? [l.players] : []))
    .sort((a, b) => (a.preferredName || a.firstName).localeCompare(b.preferredName || b.firstName))

  const when = [formatTime(s.starts_at), formatTime(s.ends_at)].filter(Boolean).join(' – ')

  return (
    <div className="mx-auto max-w-xl space-y-5 pb-24">
      <Link href="/coach" className="inline-flex items-center gap-1 text-sm font-medium text-fp-ink-2 hover:text-fp-ink">
        <ChevronLeft className="h-4 w-4" /> Today
      </Link>
      <div>
        <h1 className="font-display text-4xl text-fp-ink">{(team as { name: string } | null)?.name ?? 'Session'}</h1>
        <p className="mt-1 text-[15px] text-fp-ink-2">
          {[when, s.location].filter(Boolean).join(' · ')}
        </p>
      </div>
      <SessionLive
        session={s}
        roster={roster}
        initialAttendance={(attendance || []) as SessionAttendanceRow[]}
      />
    </div>
  )
}
