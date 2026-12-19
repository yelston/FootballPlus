import Link from 'next/link'
import { redirect } from 'next/navigation'
import { ChevronLeft } from 'lucide-react'
import { getCurrentUser } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { untyped } from '@/lib/checkin/db'
import { todayColour, todayLabel } from '@/lib/checkin/colour'
import { StudyTime, type StudyRow } from '@/components/coach/StudyTime'

export const dynamic = 'force-dynamic'

/** Champions study time (030). Admins and mentors only; everyone else goes back to Check-in. */
export default async function StudyTimePage() {
  const user = await getCurrentUser()
  if (!user) redirect('/login')

  const db = untyped(createClient())
  const { data, error } = await db.rpc('study_time_today')
  if (error) redirect('/coach')

  return (
    <div className="mx-auto max-w-md space-y-3 pb-4">
      <Link href="/coach" className="inline-flex min-h-[44px] items-center gap-1 text-sm font-semibold text-fp-ink-2">
        <ChevronLeft className="h-4 w-4" /> Check-in
      </Link>
      <div>
        <p className="text-[13px] font-semibold text-fp-ink-2">{todayLabel()}</p>
        <h1 className="font-display text-[34px] text-fp-ink">Study time</h1>
      </div>
      <StudyTime initial={(data || []) as StudyRow[]} colour={todayColour()} />
    </div>
  )
}
