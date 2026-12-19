import Link from 'next/link'
import { getFamily } from '@/lib/family'
import { createClient } from '@/lib/supabase/server'
import { untyped } from '@/lib/checkin/db'
import { CheckInClient } from '@/components/family/CheckInClient'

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
          Your coach needs to confirm your child before check-in works. Ask them at this session; your coach can tick
          you in by hand today.
        </p>
        <Link href="/family" className="font-semibold text-fp-red-dark">
          Back
        </Link>
      </div>
    )
  }

  // Each child's teams, so a player on two teams can pick which one they're here for.
  const { data: teamRows } = await untyped(createClient()).rpc('my_player_teams')
  const teams: Record<string, { id: string; name: string }[]> = {}
  for (const r of (teamRows || []) as { player_id: string; team_id: string; team_name: string }[]) {
    ;(teams[r.player_id] ||= []).push({ id: r.team_id, name: r.team_name })
  }

  return <CheckInClient code={code} players={players} teams={teams} />
}
