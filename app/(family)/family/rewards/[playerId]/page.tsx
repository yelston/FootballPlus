import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ChevronLeft } from 'lucide-react'
import { getFamily, playerName } from '@/lib/family'
import { createClient } from '@/lib/supabase/server'
import { untyped } from '@/lib/checkin/db'
import { FamilyRewards } from '@/components/points/FamilyRewards'
import type { PlayerPoints, Reward, RewardRequest } from '@/lib/points'

/** A child's rewards: what they can get with their points, and what they've asked for. */
export default async function FamilyRewardsPage({ params }: { params: { playerId: string } }) {
  const { players } = await getFamily()
  const p = players.find((x) => x.player_id === params.playerId)
  if (!p) notFound()
  const db = untyped(createClient())
  const [{ data: points }, { data: rewards }, { data: requests }] = await Promise.all([
    db.rpc('player_points', { p_player_id: p.player_id }),
    db.from('rewards').select('*').eq('active', true).order('cost'),
    db.rpc('reward_requests_list', { p_player_id: p.player_id }),
  ])
  if (!points) notFound()
  const pts = points as PlayerPoints
  return (
    <div className="space-y-4">
      <Link href={`/family/points/${p.player_id}`} className="inline-flex items-center gap-1 text-sm font-semibold text-fp-ink-2">
        <ChevronLeft className="h-4 w-4" /> Points
      </Link>
      <h1 className="font-display text-4xl text-fp-ink">Rewards</h1>
      <FamilyRewards
        playerId={p.player_id}
        name={playerName(p)}
        balance={pts.balance ?? pts.total}
        rewards={(rewards || []) as Reward[]}
        requests={(requests || []) as RewardRequest[]}
      />
    </div>
  )
}
