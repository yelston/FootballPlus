import Link from 'next/link'
import { redirect } from 'next/navigation'
import { ChevronLeft } from 'lucide-react'
import { getCurrentUser } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { untyped } from '@/lib/checkin/db'
import { StayWindows } from '@/components/stay/StayWindows'
import type { StayWindow } from '@/lib/stay'

export const dynamic = 'force-dynamic'

/** STAY windows, awards, Grand Finale and captain votes (049). Staff. */
export default async function StayWindowsPage() {
  const user = await getCurrentUser()
  if (!user) redirect('/login')
  if (user.role === 'board') redirect('/reporting/monthly')
  const db = untyped(createClient())
  const [{ data: windows, error }, { data: lead }] = await Promise.all([
    db.from('stay_windows').select('id, label, starts_on, match_days, finals_on, award_level, votes_open').order('starts_on'),
    db.rpc('is_stay_lead'),
  ])
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <Link href="/stay" className="inline-flex items-center gap-1 text-sm font-semibold text-fp-ink-2">
        <ChevronLeft className="h-4 w-4" /> STAY
      </Link>
      <h1 className="font-display text-4xl text-fp-ink md:text-5xl">Windows and awards</h1>
      {error ? (
        <p className="rounded-card bg-card p-5 text-sm text-fp-ink-2">Run database update 049 first.</p>
      ) : (
        <StayWindows windows={(windows || []) as StayWindow[]} isLead={lead === true} />
      )}
    </div>
  )
}
