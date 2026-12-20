import Link from 'next/link'
import { redirect } from 'next/navigation'
import { ChevronLeft } from 'lucide-react'
import { getCurrentUser, getUserAssignedTeamIds } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { untyped } from '@/lib/checkin/db'
import { GoalsAdmin } from '@/components/points/GoalsAdmin'
import type { TeamGoal } from '@/lib/points'

export const dynamic = 'force-dynamic'

/** Team goals (037): set a target, the team's points fill it. */
export default async function TeamGoalsPage() {
  const user = await getCurrentUser()
  if (!user) redirect('/login')
  const db = untyped(createClient())
  const [{ data: goals, error }, { data: teams }, mine] = await Promise.all([
    db.rpc('team_goals_progress'),
    db.from('teams').select('id, name').order('name'),
    getUserAssignedTeamIds(user.id),
  ])
  if (error) {
    return (
      <div className="mx-auto max-w-xl rounded-card bg-card p-5">
        <p className="font-display text-2xl text-fp-ink">Team goals not set up</p>
        <p className="mt-1 text-sm text-fp-ink-2">Run database update 037 first.</p>
      </div>
    )
  }
  const isAdmin = user.role === 'admin'
  const allTeams = (teams || []) as { id: string; name: string }[]
  const canPick = isAdmin ? allTeams : allTeams.filter((t) => mine.includes(t.id))
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <Link href="/points" className="inline-flex items-center gap-1 text-sm font-semibold text-fp-ink-2">
        <ChevronLeft className="h-4 w-4" /> Points
      </Link>
      <div>
        <h1 className="font-display text-4xl text-fp-ink md:text-5xl">Team goals</h1>
        <p className="mt-1 text-[15px] text-fp-ink-2">
          Players fill a goal with the points they earn after it starts, and keep their own points.
        </p>
      </div>
      <GoalsAdmin goals={(goals || []) as TeamGoal[]} teams={canPick} isAdmin={isAdmin} />
    </div>
  )
}
