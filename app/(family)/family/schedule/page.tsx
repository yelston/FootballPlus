import Link from 'next/link'
import { ChevronLeft } from 'lucide-react'
import { createClient } from '@/lib/supabase/server'
import { untyped } from '@/lib/checkin/db'
import { todayInSingapore } from '@/lib/checkin/time'
import { FamilySchedule } from '@/components/schedule/FamilySchedule'
import type { FamilyItem } from '@/lib/schedule'

/** Next 3 weeks for every child: training, matches, and a one-tap "can't come". */
export default async function FamilySchedulePage() {
  const { data } = await untyped(createClient()).rpc('family_upcoming', { p_days: 21 })
  return (
    <div className="space-y-4">
      <Link href="/family" className="inline-flex items-center gap-1 text-sm font-semibold text-fp-ink-2">
        <ChevronLeft className="h-4 w-4" /> Home
      </Link>
      <div>
        <h1 className="font-display text-4xl text-fp-ink">Coming up</h1>
        <p className="mt-1 text-[15px] text-fp-ink-2">The next 3 weeks. If your child can&apos;t come, tap Can&apos;t come and pick a reason so the coach knows.</p>
      </div>
      <FamilySchedule items={(data || []) as FamilyItem[]} today={todayInSingapore()} />
    </div>
  )
}
