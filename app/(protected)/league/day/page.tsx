import Link from 'next/link'
import { ChevronLeft } from 'lucide-react'
import { requireAdmin } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { untyped } from '@/lib/checkin/db'
import {
  ClassificationDay,
  type DayLeague,
  type DayTeam,
  type DayMatch,
  type PoolRow,
} from '@/components/league/ClassificationDay'

export const dynamic = 'force-dynamic'

/** Classification round (034): pools, fixtures, results, tables, final positions. Admins only. */
export default async function LeagueDayPage() {
  await requireAdmin()
  const db = untyped(createClient())
  const { data: leagues } = await db.from('leagues').select('*').order('created_at', { ascending: false }).limit(1)
  const league = ((leagues || []) as DayLeague[])[0]
  if (!league || !('pitches' in league)) {
    return (
      <div className="mx-auto max-w-xl rounded-card bg-card p-5">
        <p className="font-display text-2xl text-fp-ink">Classification round not set up</p>
        <p className="mt-1 text-sm text-fp-ink-2">Run database update 034 first.</p>
      </div>
    )
  }
  const [{ data: teams }, { data: matches }, { data: table }] = await Promise.all([
    db
      .from('league_teams')
      .select('id, age_group, club, team_name, status, pool, pool_seed, final_position, division')
      .eq('league_id', league.id)
      .neq('status', 'withdrawn')
      .order('team_name'),
    db
      .from('league_matches')
      .select('*')
      .eq('league_id', league.id)
      .in('stage', ['pool', 'placement'])
      .order('kickoff')
      .order('pitch'),
    db.rpc('league_pool_table', { p_league_id: league.id }),
  ])

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <Link href="/league" className="inline-flex items-center gap-1 text-sm font-semibold text-fp-ink-2">
        <ChevronLeft className="h-4 w-4" /> Team registration
      </Link>
      <ClassificationDay
        league={league}
        teams={(teams || []) as DayTeam[]}
        matches={(matches || []) as DayMatch[]}
        table={(table || []) as PoolRow[]}
      />
    </div>
  )
}
