import { redirect } from 'next/navigation'
import { getCurrentUser } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { untyped } from '@/lib/checkin/db'
import { ReviewList } from '@/components/reviews/ReviewList'
import type { ReviewStatusRow } from '@/lib/reviews'

export const dynamic = 'force-dynamic'

/** Coach reviews (035): every team's players, latest review and who is due. */
export default async function ReviewsPage() {
  const user = await getCurrentUser()
  if (!user) redirect('/login')
  const db = untyped(createClient())
  const [{ data: rows, error }, { data: settings }] = await Promise.all([
    db.rpc('review_status'),
    db.from('app_settings').select('review_every_months').maybeSingle(),
  ])
  if (error) {
    return (
      <div className="mx-auto max-w-xl rounded-card bg-card p-5">
        <p className="font-display text-2xl text-fp-ink">Reviews not set up</p>
        <p className="mt-1 text-sm text-fp-ink-2">Run database update 035 first.</p>
      </div>
    )
  }
  const months = (settings as { review_every_months: number } | null)?.review_every_months ?? 6
  return <ReviewList rows={(rows || []) as ReviewStatusRow[]} months={months} isAdmin={user.role === 'admin'} />
}
