import Link from 'next/link'
import { redirect } from 'next/navigation'
import { ChevronLeft } from 'lucide-react'
import { getCurrentUser } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { untyped } from '@/lib/checkin/db'
import { RewardsAdmin } from '@/components/points/RewardsAdmin'
import type { Reward, RewardRequest } from '@/lib/points'

export const dynamic = 'force-dynamic'

/** Rewards (038): requests to approve and hand over, and the catalogue. Admins and staff manage. */
export default async function RewardsPage() {
  const user = await getCurrentUser()
  if (!user) redirect('/login')
  const db = untyped(createClient())
  const [{ data: requests, error }, { data: rewards }] = await Promise.all([
    db.rpc('reward_requests_list'),
    db.from('rewards').select('*').order('active', { ascending: false }).order('cost'),
  ])
  if (error) {
    return (
      <div className="mx-auto max-w-xl rounded-card bg-card p-5">
        <p className="font-display text-2xl text-fp-ink">Rewards not set up</p>
        <p className="mt-1 text-sm text-fp-ink-2">Run database update 038 first.</p>
      </div>
    )
  }
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <Link href="/points" className="inline-flex items-center gap-1 text-sm font-semibold text-fp-ink-2">
        <ChevronLeft className="h-4 w-4" /> Points
      </Link>
      <h1 className="font-display text-4xl text-fp-ink md:text-5xl">Rewards</h1>
      <RewardsAdmin
        requests={(requests || []) as RewardRequest[]}
        rewards={(rewards || []) as Reward[]}
        canManage={user.role === 'admin' || user.role === 'staff'}
      />
    </div>
  )
}
