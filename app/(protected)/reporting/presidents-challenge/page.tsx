import { requireRole } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { untyped } from '@/lib/checkin/db'
import { todayInSingapore } from '@/lib/checkin/time'
import { PresidentsChallengeView } from '@/components/reporting/PresidentsChallengeView'
import { GRANT_START, type PresidentsChallengeReport } from '@/lib/presidentsChallenge'

export const dynamic = 'force-dynamic'

const isDate = (s?: string) => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s)

/** President's Challenge report (042). Admins pick any date range; default is the grant so far. */
export default async function PresidentsChallengePage({ searchParams }: { searchParams: { from?: string; to?: string } }) {
  await requireRole(['admin'])
  const today = todayInSingapore()
  const from = isDate(searchParams.from) ? (searchParams.from as string) : GRANT_START
  let to = isDate(searchParams.to) ? (searchParams.to as string) : today
  if (to < from) to = from

  const { data, error } = await untyped(createClient()).rpc('presidents_challenge_report', { p_from: from, p_to: to })
  if (error || !data) {
    return (
      <div className="mx-auto max-w-xl rounded-card bg-card p-5">
        <p className="font-display text-2xl text-fp-ink">Report not ready</p>
        <p className="mt-1 text-sm text-fp-ink-2">Run database update 042 first.</p>
      </div>
    )
  }
  return <PresidentsChallengeView report={data as PresidentsChallengeReport} today={today} />
}
