import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ChevronLeft } from 'lucide-react'
import { getFamily, playerName } from '@/lib/family'
import { createClient } from '@/lib/supabase/server'
import { untyped } from '@/lib/checkin/db'
import { PointsHistory } from '@/components/points/PointsHistory'
import type { PlayerPoints } from '@/lib/points'

/** A child's own superhero points. Families never see other players' points. */
export default async function FamilyPointsPage({ params }: { params: { playerId: string } }) {
  const { players } = await getFamily()
  const p = players.find((x) => x.player_id === params.playerId)
  if (!p) notFound()
  const { data } = await untyped(createClient()).rpc('player_points', { p_player_id: p.player_id })
  if (!data) notFound()
  return (
    <div className="space-y-4">
      <Link href="/family" className="inline-flex items-center gap-1 text-sm font-semibold text-fp-ink-2">
        <ChevronLeft className="h-4 w-4" /> Home
      </Link>
      <PointsHistory data={data as PlayerPoints} name={playerName(p)} rewardsHref={`/family/rewards/${p.player_id}`} />
    </div>
  )
}
