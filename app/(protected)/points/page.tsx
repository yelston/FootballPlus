import Link from 'next/link'
import { redirect } from 'next/navigation'
import { Gift, Settings2, Trophy } from 'lucide-react'
import { getCurrentUser } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { untyped } from '@/lib/checkin/db'
import { PointsBoard } from '@/components/points/PointsBoard'
import type { PointRule, TeamPointsRow } from '@/lib/points'

export const dynamic = 'force-dynamic'

/** Staff: give superhero points. My teams first; tap a player to give or see their points. */
export default async function PointsPage() {
  const user = await getCurrentUser()
  if (!user) redirect('/login')
  const db = untyped(createClient())
  const [{ data: rows, error }, { data: rules }] = await Promise.all([
    db.rpc('team_points'),
    db.from('point_rules').select('*').order('sort_order'),
  ])
  if (error) {
    return (
      <div className="mx-auto max-w-xl rounded-card bg-card p-5">
        <p className="font-display text-2xl text-fp-ink">Points not set up</p>
        <p className="mt-1 text-sm text-fp-ink-2">Run database update 036 first.</p>
      </div>
    )
  }
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="flex flex-wrap items-end gap-2">
        <div className="flex-1">
          <p className="text-[13px] font-semibold text-fp-ink-2">Superhero points</p>
          <h1 className="font-display text-4xl text-fp-ink md:text-5xl">Points</h1>
        </div>
        <Link href="/points/rewards" className="flex h-11 items-center gap-1.5 rounded-xl bg-card px-4 text-sm font-semibold text-fp-ink">
          <Gift className="h-4 w-4" /> Rewards
        </Link>
        <Link href="/points/goals" className="flex h-11 items-center gap-1.5 rounded-xl bg-card px-4 text-sm font-semibold text-fp-ink">
          <Trophy className="h-4 w-4" /> Team goals
        </Link>
        {user.role === 'admin' && (
          <Link href="/points/settings" className="flex h-11 items-center gap-1.5 rounded-xl bg-card px-4 text-sm font-semibold text-fp-ink">
            <Settings2 className="h-4 w-4" /> Point values
          </Link>
        )}
      </div>
      <PointsBoard rows={(rows || []) as TeamPointsRow[]} rules={((rules || []) as PointRule[]).filter((r) => r.kind === 'given' && r.active)} />
    </div>
  )
}
