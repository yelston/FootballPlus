import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { ChevronLeft } from 'lucide-react'
import { getCurrentUser } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { untyped } from '@/lib/checkin/db'
import { formatTime, todayInSingapore } from '@/lib/checkin/time'
import type { RosterPlayer } from '@/lib/checkin/types'
import { TeamCheckIn } from '@/components/coach/TeamCheckIn'
import { loadTeamIns } from '@/lib/checkin/teamIns'

export const dynamic = 'force-dynamic'

export default async function TeamTodayPage({ params }: { params: { id: string } }) {
  const user = await getCurrentUser()
  if (!user) redirect('/login')
  const db = untyped(createClient())

  const [{ data: team }, { data: links }, { data: sessions }, { data: canHelp }, ins] = await Promise.all([
    db.from('teams').select('id, name').eq('id', params.id).maybeSingle(),
    db.from('player_teams').select('players(id, firstName, lastName, preferredName)').eq('teamId', params.id),
    db
      .from('sessions')
      .select('starts_at')
      .eq('team_id', params.id)
      .eq('session_date', todayInSingapore())
      .eq('source', 'app')
      .neq('status', 'cancelled')
      .order('starts_at', { ascending: true })
      .limit(1),
    db.rpc('can_help_check_in', { p_team_id: params.id }),
    loadTeamIns(db, params.id),
  ])
  if (!team) notFound()

  const roster = ((links || []) as { players: RosterPlayer | RosterPlayer[] | null }[])
    .flatMap((l) => (Array.isArray(l.players) ? l.players : l.players ? [l.players] : []))
    .sort((a, b) => (a.preferredName || a.firstName).localeCompare(b.preferredName || b.firstName))

  const firstStart = ((sessions || []) as { starts_at: string | null }[])[0]?.starts_at ?? null
  const inCount = new Set((ins || []).map((r) => r.player_id)).size

  return (
    <div className="mx-auto max-w-md space-y-4 pb-24">
      <Link href="/coach" className="inline-flex min-h-[44px] items-center gap-1 text-sm font-medium text-fp-ink-2 hover:text-fp-ink">
        <ChevronLeft className="h-4 w-4" /> Check-in
      </Link>
      <div className="flex items-end gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="font-display text-[34px] leading-tight text-fp-ink">{(team as { name: string }).name}</h1>
          <p className="text-[15px] text-fp-ink-2">
            Today{firstStart ? ` · from ${formatTime(firstStart)}` : ' · not started yet'}
          </p>
        </div>
        <p className="font-display text-4xl text-fp-ink">
          {inCount}
          <span className="text-xl text-fp-ink-3">/{roster.length}</span>
        </p>
      </div>
      <TeamCheckIn teamId={params.id} roster={roster} initialIns={ins || []} canHelp={canHelp !== false} />
    </div>
  )
}
