import Link from 'next/link'
import { ChevronLeft } from 'lucide-react'
import { createClient } from '@/lib/supabase/server'
import { untyped } from '@/lib/checkin/db'
import { WemwbsForm } from '@/components/stay/WemwbsForm'
import type { FamilyWemwbs } from '@/lib/stay'

/** STAY wellbeing check (WEMWBS, 047): when joining and at each finals day. */
export default async function WemwbsPage({ params }: { params: { playerId: string } }) {
  const { data } = await untyped(createClient()).rpc('family_wemwbs')
  const check = ((data || []) as FamilyWemwbs[]).find((c) => c.player_id === params.playerId)
  const back = (
    <Link href="/family" className="inline-flex items-center gap-1 text-sm font-semibold text-fp-ink-2">
      <ChevronLeft className="h-4 w-4" /> Home
    </Link>
  )
  if (!check) {
    return (
      <div className="space-y-4">
        {back}
        <p className="rounded-card bg-card px-4 py-4 text-sm text-fp-ink-2">Nothing to fill in right now. Thanks!</p>
      </div>
    )
  }
  const name = check.preferred_name || check.first_name
  return (
    <div className="space-y-4">
      {back}
      <div>
        <h1 className="font-display text-4xl text-fp-ink">Wellbeing check</h1>
        <p className="mt-1 text-[15px] text-fp-ink-2">
          For {name}{check.round_label ? ` · ${check.round_label}` : ''}. About 3 minutes. Answer for yourself; there are no right answers. Your coaches don&apos;t see your answers.
        </p>
      </div>
      <WemwbsForm check={check} name={name} />
    </div>
  )
}
