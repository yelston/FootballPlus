import { headers } from 'next/headers'
import { requireAdmin } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { untyped } from '@/lib/checkin/db'
import { LeagueAdmin, type LeagueTeamRow, type LeagueRow } from '@/components/league/LeagueAdmin'

export const dynamic = 'force-dynamic'

/** Champions Football League coordinator screen (033). Admins only. */
export default async function LeaguePage() {
  await requireAdmin()
  const db = untyped(createClient())
  const { data: leagues } = await db.from('leagues').select('*').order('created_at', { ascending: false }).limit(1)
  const league = ((leagues || []) as LeagueRow[])[0]
  if (!league) {
    return (
      <div className="mx-auto max-w-xl rounded-card bg-card p-5">
        <p className="font-display text-2xl text-fp-ink">League not set up</p>
        <p className="mt-1 text-sm text-fp-ink-2">Run database update 033 to create the 2027 league.</p>
      </div>
    )
  }
  const { data: teams } = await db
    .from('league_teams')
    .select('id, age_group, club, team_name, manager_name, manager_phone, manager_email, status, created_at, league_players(first_name, last_initial, birth_year)')
    .eq('league_id', league.id)
    .order('created_at')

  const h = headers()
  const origin = `${h.get('x-forwarded-proto') || 'https'}://${h.get('x-forwarded-host') || h.get('host')}`

  return <LeagueAdmin league={league} teams={(teams || []) as LeagueTeamRow[]} signupUrl={`${origin}/cfl/register?code=${league.registration_code}`} />
}
