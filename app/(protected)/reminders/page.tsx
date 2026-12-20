import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { getCurrentUser } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { untyped } from '@/lib/checkin/db'
import { RemindersSettings } from '@/components/push/RemindersSettings'
import { PushAdmin, type PushOverview } from '@/components/push/PushAdmin'
import { PushKeyMaker } from '@/components/push/PushKeyMaker'

export const dynamic = 'force-dynamic'

/** Staff: turn on follow-up alerts for this phone. Admins also see counts and reminder timing (044). */
export default async function RemindersPage() {
  const user = await getCurrentUser()
  if (!user) redirect('/login')
  if (user.role === 'board') redirect('/reporting/monthly')

  let overview: PushOverview | null = null
  if (user.role === 'admin') {
    const { data } = await untyped(createClient()).rpc('push_overview')
    overview = ((data || []) as PushOverview[])[0] ?? null
  }
  const host = headers().get('host') || 'fbplus-dev.vercel.app'

  return (
    <div className="mx-auto max-w-xl space-y-6">
      <div>
        <h1 className="font-display text-4xl text-fp-ink md:text-5xl">Reminders</h1>
        <p className="mt-1 text-[15px] text-fp-ink-2">
          Get an alert on your phone when a player needs a follow-up. Families turn on their own reminders for training, matches and rewards from their home screen.
        </p>
      </div>
      {user.role === 'admin' && !process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY && <PushKeyMaker />}
      <RemindersSettings audience="staff" />
      {overview && <PushAdmin overview={overview} suggestedUrl={`https://${host}/api/push/send`} />}
    </div>
  )
}
