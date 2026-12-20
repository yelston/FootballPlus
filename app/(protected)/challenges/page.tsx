import { redirect } from 'next/navigation'
import { getCurrentUser, getUserAssignedTeamIds } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { untyped } from '@/lib/checkin/db'
import { ChallengesAdmin } from '@/components/challenges/ChallengesAdmin'
import type { ChallengeOverview, ChallengeWaiting } from '@/lib/challenges'

export const dynamic = 'force-dynamic'

/** Home skill challenges (039): who's waiting to show the coach, and the challenges themselves. */
export default async function ChallengesPage() {
  const user = await getCurrentUser()
  if (!user) redirect('/login')
  if (user.role === 'board') redirect('/reporting/monthly')
  const db = untyped(createClient())
  const [{ data: list, error }, { data: waiting }, { data: teams }, mine] = await Promise.all([
    db.rpc('challenges_overview'),
    db.rpc('challenges_waiting'),
    db.from('teams').select('id, name').order('name'),
    getUserAssignedTeamIds(user.id),
  ])
  if (error) {
    return (
      <div className="mx-auto max-w-xl rounded-card bg-card p-5">
        <p className="font-display text-2xl text-fp-ink">Skill challenges not set up</p>
        <p className="mt-1 text-sm text-fp-ink-2">Run database update 039 first.</p>
      </div>
    )
  }
  const isAdmin = user.role === 'admin'
  const allTeams = (teams || []) as { id: string; name: string }[]
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div>
        <h1 className="font-display text-4xl text-fp-ink md:text-5xl">Skill challenges</h1>
        <p className="mt-1 text-[15px] text-fp-ink-2">
          Players practise at home and show you at training. When you&apos;ve seen it, tap Seen it and they get the points.
        </p>
      </div>
      <ChallengesAdmin
        challenges={(list || []) as ChallengeOverview[]}
        waiting={(waiting || []) as ChallengeWaiting[]}
        teams={isAdmin ? allTeams : allTeams.filter((t) => mine.includes(t.id))}
        isAdmin={isAdmin}
      />
    </div>
  )
}
