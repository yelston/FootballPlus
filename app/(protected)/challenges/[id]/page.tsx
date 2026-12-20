import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { ChevronLeft } from 'lucide-react'
import { getCurrentUser, getUserAssignedTeamIds } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { untyped } from '@/lib/checkin/db'
import { ChallengePlayers } from '@/components/challenges/ChallengePlayers'
import type { ChallengeOverview, ChallengePlayer } from '@/lib/challenges'

export const dynamic = 'force-dynamic'

/** One challenge: every player on the team, with who's done it. A club-wide one picks a team first. */
export default async function ChallengePage({ params, searchParams }: { params: { id: string }; searchParams: { team?: string } }) {
  const user = await getCurrentUser()
  if (!user) redirect('/login')
  const db = untyped(createClient())
  const { data: list } = await db.rpc('challenges_overview')
  const c = ((list || []) as ChallengeOverview[]).find((x) => x.id === params.id)
  if (!c) notFound()

  let teamId = c.team_id
  let teams: { id: string; name: string }[] = []
  if (!teamId) {
    const [{ data }, mine] = await Promise.all([db.from('teams').select('id, name').order('name'), getUserAssignedTeamIds(user.id)])
    const all = (data || []) as { id: string; name: string }[]
    teams = [...all.filter((t) => mine.includes(t.id)), ...all.filter((t) => !mine.includes(t.id))]
    teamId = searchParams.team && all.some((t) => t.id === searchParams.team) ? searchParams.team : teams[0]?.id || null
  }
  const { data: rows } = teamId ? await db.rpc('challenge_players', { p_challenge_id: c.id, p_team_id: teamId }) : { data: [] }

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <Link href="/challenges" className="inline-flex items-center gap-1 text-sm font-semibold text-fp-ink-2">
        <ChevronLeft className="h-4 w-4" /> Skill challenges
      </Link>
      <div>
        <h1 className="font-display text-4xl text-fp-ink md:text-5xl">{c.title}</h1>
        <p className="mt-1 text-[15px] text-fp-ink-2">
          {c.team_name || 'Whole club'} · {c.points} points
        </p>
        {c.how_to && <p className="mt-2 whitespace-pre-line text-[15px] text-fp-ink">{c.how_to}</p>}
      </div>
      <ChallengePlayers challengeId={c.id} points={c.points} players={(rows || []) as ChallengePlayer[]} teams={teams} teamId={teamId} />
    </div>
  )
}
