import Link from 'next/link'
import { redirect } from 'next/navigation'
import { ChevronLeft } from 'lucide-react'
import { getCurrentUser } from '@/lib/auth'
import { agoLabel, getTodayTeams } from '@/lib/checkin/today'
import { AllTeams } from '@/components/coach/AllTeams'

export const dynamic = 'force-dynamic'

export default async function AllTeamsPage() {
  const user = await getCurrentUser()
  if (!user) redirect('/login')
  const { teams, totalIn } = await getTodayTeams(user.id)
  const now = Date.now()
  const lastIn = Object.fromEntries(teams.map((t) => [t.id, agoLabel(t.lastInAt, now)]))

  return (
    <div className="mx-auto max-w-md space-y-4 pb-24">
      <Link href="/coach" className="inline-flex min-h-[44px] items-center gap-1 text-sm font-medium text-fp-ink-2 hover:text-fp-ink">
        <ChevronLeft className="h-4 w-4" /> Check-in
      </Link>
      <div>
        <h1 className="font-display text-[34px] text-fp-ink">All teams</h1>
        <p className="text-[15px] text-fp-ink-2">
          {teams.length} teams · <b className="text-fp-ink">{totalIn}</b> checked in today
        </p>
      </div>
      <AllTeams teams={teams} lastIn={lastIn} />
    </div>
  )
}
