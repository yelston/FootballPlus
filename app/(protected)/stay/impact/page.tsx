import Link from 'next/link'
import { redirect } from 'next/navigation'
import { ChevronLeft } from 'lucide-react'
import { getCurrentUser } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { untyped } from '@/lib/checkin/db'
import { StayImpactView } from '@/components/stay/StayImpactView'
import type { StayImpact } from '@/lib/stay'

export const dynamic = 'force-dynamic'

/** STAY impact dashboard (049). Staff see group figures; the lead can export anonymised rows. */
export default async function StayImpactPage() {
  const user = await getCurrentUser()
  if (!user) redirect('/login')
  if (user.role === 'board') redirect('/reporting/monthly')
  const db = untyped(createClient())
  const [{ data: impact, error }, { data: lead }] = await Promise.all([db.rpc('stay_impact'), db.rpc('is_stay_lead')])
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <Link href="/stay" className="inline-flex items-center gap-1 text-sm font-semibold text-fp-ink-2">
        <ChevronLeft className="h-4 w-4" /> STAY
      </Link>
      <h1 className="font-display text-4xl text-fp-ink md:text-5xl">Impact</h1>
      {error || !impact ? (
        <p className="rounded-card bg-card p-5 text-sm text-fp-ink-2">Run database update 049 first.</p>
      ) : (
        <StayImpactView impact={impact as StayImpact} isLead={lead === true} />
      )}
    </div>
  )
}
