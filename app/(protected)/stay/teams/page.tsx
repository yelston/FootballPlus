import Link from 'next/link'
import { redirect } from 'next/navigation'
import { ChevronLeft } from 'lucide-react'
import { getCurrentUser } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { untyped } from '@/lib/checkin/db'
import { StayTeams } from '@/components/stay/StayTeams'
import type { StayPlayer, StayWindow } from '@/lib/stay'

export const dynamic = 'force-dynamic'

/** STAY team points, huddle ticks and shout-outs (049). Staff. */
export default async function StayTeamsPage() {
  const user = await getCurrentUser()
  if (!user) redirect('/login')
  if (user.role === 'board') redirect('/reporting/monthly')
  const db = untyped(createClient())
  const [{ data: windows, error }, { data: players }, { data: lead }] = await Promise.all([
    db.from('stay_windows').select('id, label, starts_on, match_days, finals_on, award_level, votes_open').order('starts_on'),
    db.rpc('stay_players'),
    db.rpc('is_stay_lead'),
  ])
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <Link href="/stay" className="inline-flex items-center gap-1 text-sm font-semibold text-fp-ink-2">
        <ChevronLeft className="h-4 w-4" /> STAY
      </Link>
      <div>
        <h1 className="font-display text-4xl text-fp-ink md:text-5xl">Team points</h1>
        <p className="mt-1 text-[15px] text-fp-ink-2">Counted from check-ins, wellbeing checks and get-started sessions. Staff only tick the huddle and reflection.</p>
      </div>
      {error ? (
        <p className="rounded-card bg-card p-5 text-sm text-fp-ink-2">Run database update 049 first.</p>
      ) : (
        <StayTeams windows={(windows || []) as StayWindow[]} players={(players || []) as StayPlayer[]} isLead={lead === true} />
      )}
    </div>
  )
}
