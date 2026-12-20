import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ChevronLeft } from 'lucide-react'
import { getFamily, playerName } from '@/lib/family'
import { createClient } from '@/lib/supabase/server'
import { untyped } from '@/lib/checkin/db'
import { PointsHistory } from '@/components/points/PointsHistory'
import type { PlayerPoints } from '@/lib/points'
import { BadgeList } from '@/components/leadership/BadgeList'
import type { Badge } from '@/lib/leadership'

/** A child's own superhero points. Families never see other players' points. */
export default async function FamilyPointsPage({ params }: { params: { playerId: string } }) {
  const { players } = await getFamily()
  const p = players.find((x) => x.player_id === params.playerId)
  if (!p) notFound()
  const db = untyped(createClient())
  const [{ data }, { data: badgeRows }] = await Promise.all([
    db.rpc('player_points', { p_player_id: p.player_id }),
    db.rpc('player_badges', { p_player_id: p.player_id }), // 046; missing = no badges
  ])
  if (!data) notFound()
  const badges = (badgeRows || []) as Badge[]
  return (
    <div className="space-y-4">
      <Link href="/family" className="inline-flex items-center gap-1 text-sm font-semibold text-fp-ink-2">
        <ChevronLeft className="h-4 w-4" /> Home
      </Link>
      {badges.length > 0 && (
        <section className="rounded-card bg-card p-4">
          <h2 className="mb-3 text-xs font-semibold uppercase tracking-wide text-fp-ink-3">{playerName(p)}&apos;s leadership badges</h2>
          <BadgeList badges={badges} />
        </section>
      )}
      <PointsHistory data={data as PlayerPoints} name={playerName(p)} rewardsHref={`/family/rewards/${p.player_id}`} />
    </div>
  )
}
