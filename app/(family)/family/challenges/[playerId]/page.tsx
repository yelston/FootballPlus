import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ChevronLeft } from 'lucide-react'
import { getFamily, playerName } from '@/lib/family'
import { createClient } from '@/lib/supabase/server'
import { untyped } from '@/lib/checkin/db'
import { FamilyChallenges } from '@/components/challenges/FamilyChallenges'
import type { FamilyChallenge } from '@/lib/challenges'

/** A child's home skill challenges: practise at home, show the coach at training. */
export default async function FamilyChallengesPage({ params }: { params: { playerId: string } }) {
  const { players } = await getFamily()
  const p = players.find((x) => x.player_id === params.playerId)
  if (!p) notFound()
  const db = untyped(createClient())
  const { data } = await db.rpc('family_challenges', { p_player_id: p.player_id })
  return (
    <div className="space-y-4">
      <Link href="/family" className="inline-flex items-center gap-1 text-sm font-semibold text-fp-ink-2">
        <ChevronLeft className="h-4 w-4" /> Home
      </Link>
      <div>
        <h1 className="font-display text-4xl text-fp-ink">Skill challenges</h1>
        <p className="mt-1 text-[15px] text-fp-ink-2">
          Practise at home, then show your coach at training. When the coach sees it, you get the points.
        </p>
      </div>
      <FamilyChallenges playerId={p.player_id} name={playerName(p)} challenges={(data || []) as FamilyChallenge[]} />
    </div>
  )
}
