import Link from 'next/link'
import { getFamily } from '@/lib/family'
import { createClient } from '@/lib/supabase/server'
import { untyped } from '@/lib/checkin/db'
import { CheckInClient, type PlayerTeam } from '@/components/family/CheckInClient'
import { todayColour } from '@/lib/checkin/colour'

export default async function CheckInPage({ searchParams }: { searchParams: { k?: string } }) {
  const { players } = await getFamily()
  const code = (searchParams.k || '').toUpperCase().replace(/[^A-Z0-9]/g, '')

  if (!code) {
    return (
      <div className="space-y-4 rounded-card bg-card p-5">
        <p className="font-display text-2xl text-fp-ink">No code found</p>
        <Link href="/scan" className="font-semibold text-fp-red-dark">
          Scan again
        </Link>
      </div>
    )
  }

  if (players.length === 0) {
    return (
      <div className="space-y-3 rounded-card bg-card p-5">
        <p className="font-display text-2xl text-fp-ink">Not set up yet</p>
        <p className="text-[15px] text-fp-ink-2">
          Your coach needs to confirm your child before check-in works. Ask them at this session; your coach can check
          you in by hand today.
        </p>
        <Link href="/family" className="font-semibold text-fp-red-dark">
          Back
        </Link>
      </div>
    )
  }

  // Each child's teams, with how many are checking in now (026). Falls back to 025 if 026 isn't live yet.
  const db = untyped(createClient())
  const teams: Record<string, PlayerTeam[]> = {}
  const v2 = await db.rpc('my_teams_today')
  const rows = v2.error ? (await db.rpc('my_player_teams')).data : v2.data
  for (const r of (rows || []) as { player_id: string; team_id: string; team_name: string; checked_in_today?: number }[]) {
    ;(teams[r.player_id] ||= []).push({ id: r.team_id, name: r.team_name, checkingIn: r.checked_in_today ?? 0 })
  }

  return <CheckInClient code={code} players={players} teams={teams} colour={todayColour()} />
}
