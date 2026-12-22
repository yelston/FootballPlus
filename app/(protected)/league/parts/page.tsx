import Link from 'next/link'
import { headers } from 'next/headers'
import { ChevronLeft } from 'lucide-react'
import { requireAdmin } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { untyped } from '@/lib/checkin/db'
import {
  LeagueParts,
  type PartsLeague,
  type PartsMatch,
  type PartsReport,
  type PartsTeam,
} from '@/components/league/LeagueParts'

export const dynamic = 'force-dynamic'

/** Part I and Part II (048): match days, fixtures, referees, links and the end-of-Part report. Admins only. */
export default async function LeaguePartsPage() {
  await requireAdmin()
  const db = untyped(createClient())
  const { data: leagues } = await db.from('leagues').select('*').order('created_at', { ascending: false }).limit(1)
  const league = ((leagues || []) as PartsLeague[])[0]
  if (!league || !('referee_token' in league)) {
    return (
      <div className="mx-auto max-w-xl rounded-card bg-card p-5">
        <p className="font-display text-2xl text-fp-ink">Match-day tools not set up</p>
        <p className="mt-1 text-sm text-fp-ink-2">Run database update 048 first.</p>
      </div>
    )
  }
  const [{ data: teams }, { data: matches }, { data: report }, { data: refs }] = await Promise.all([
    db
      .from('league_teams')
      .select('id, age_group, team_name, division, final_position, edit_token')
      .eq('league_id', league.id)
      .neq('status', 'withdrawn')
      .order('age_group')
      .order('team_name'),
    db
      .from('league_matches')
      .select('id, age_group, stage, part, division, home_team_id, away_team_id, home_label, match_date, kickoff, pitch, status, home_score, away_score, referee_name, referee_player_id')
      .eq('league_id', league.id)
      .in('stage', ['division', 'final'])
      .order('match_date')
      .order('kickoff')
      .order('pitch'),
    db.rpc('league_part_report', { p_league_id: league.id }),
    db.from('role_log').select('player_id, players!role_log_player_id_fkey("firstName", "lastName")').eq('role_key', 'young_referee'),
  ])

  const seen = new Map<string, string>()
  for (const r of (refs || []) as unknown as { player_id: string; players: { firstName: string; lastName: string } | null }[]) {
    if (r.players) seen.set(r.player_id, `${r.players.firstName} ${r.players.lastName.charAt(0)}`)
  }
  const youngRefs = Array.from(seen.entries())
    .map(([id, name]) => ({ id, name }))
    .sort((a, b) => a.name.localeCompare(b.name))

  const h = headers()
  const origin = `${h.get('x-forwarded-proto') || 'https'}://${h.get('x-forwarded-host') || h.get('host')}`

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Link href="/league" className="inline-flex items-center gap-1 text-sm font-semibold text-fp-ink-2">
        <ChevronLeft className="h-4 w-4" /> League
      </Link>
      <LeagueParts
        league={league}
        teams={(teams || []) as PartsTeam[]}
        matches={(matches || []) as PartsMatch[]}
        report={(report || { parts: [], character: [], referees: [] }) as PartsReport}
        youngRefs={youngRefs}
        origin={origin}
      />
    </div>
  )
}
