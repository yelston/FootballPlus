import { redirect } from 'next/navigation'
import { getCurrentUser, getUserAssignedTeamIds } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { untyped } from '@/lib/checkin/db'
import { todayInSingapore } from '@/lib/checkin/time'
import { LeadersAdmin } from '@/components/leadership/LeadersAdmin'
import { RolesAdmin } from '@/components/leadership/RolesAdmin'
import type { LeadershipRole, PickPlayer, RoleEntry, RoleSummary } from '@/lib/leadership'

export const dynamic = 'force-dynamic'

type P = { id: string; firstName: string; preferredName: string | null; lastName: string; dob: string | null }
const pick = (p: P): PickPlayer => ({ id: p.id, name: `${p.preferredName || p.firstName} ${p.lastName}`, dob: p.dob })

/** Leadership badges (046): give roles (captain, buddy, young referee…) and see the role log. */
export default async function LeadersPage({ searchParams }: { searchParams: { team?: string; player?: string } }) {
  const user = await getCurrentUser()
  if (!user) redirect('/login')
  if (user.role === 'board') redirect('/reporting/monthly')
  const db = untyped(createClient())
  const [{ data: teamRows }, mine, { data: roleRows, error }] = await Promise.all([
    db.from('teams').select('id, name').order('name'),
    getUserAssignedTeamIds(user.id),
    db.from('leadership_roles').select('*').order('sort_order'),
  ])
  if (error) {
    return (
      <div className="mx-auto max-w-xl rounded-card bg-card p-5">
        <p className="font-display text-2xl text-fp-ink">Leadership not set up</p>
        <p className="mt-1 text-sm text-fp-ink-2">Run database update 046 first.</p>
      </div>
    )
  }
  const all = (teamRows || []) as { id: string; name: string }[]
  const teams = [...all.filter((t) => mine.includes(t.id)), ...all.filter((t) => !mine.includes(t.id))]
  // Coming from a player profile: open that player's first team.
  let teamId = searchParams.team
  if (!teamId && searchParams.player) {
    const { data } = await db.from('player_teams').select('teamId').eq('playerId', searchParams.player).limit(1)
    teamId = ((data || []) as { teamId: string }[])[0]?.teamId
  }
  const team = teams.find((t) => t.id === teamId) || teams[0]
  if (!team) return <p className="rounded-card bg-card p-5 text-sm text-fp-ink-2">No teams yet.</p>

  const isAdmin = user.role === 'admin'
  const today = todayInSingapore()
  const yearAgo = new Date(Date.parse(today) - 365 * 864e5).toISOString().slice(0, 10)
  const [{ data: teamPlayers }, { data: everyone }, { data: log }, { data: summary }] = await Promise.all([
    db.from('player_teams').select('players(id, firstName, preferredName, lastName, dob)').eq('teamId', team.id),
    db.from('players').select('id, firstName, preferredName, lastName, dob').order('firstName'),
    db.rpc('role_log_list', { p_team_id: team.id, p_player_id: null, p_limit: 200 }),
    isAdmin ? db.rpc('leadership_summary', { p_from: yearAgo, p_to: today }) : Promise.resolve({ data: null }),
  ])
  const players = ((teamPlayers || []) as unknown as { players: P | null }[])
    .map((r) => r.players)
    .filter((p): p is P => !!p)
    .map(pick)
    .sort((a, b) => a.name.localeCompare(b.name))
  const roles = (roleRows || []) as LeadershipRole[]

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div>
        <h1 className="font-display text-4xl text-fp-ink md:text-5xl">Leaders</h1>
        <p className="mt-1 text-[15px] text-fp-ink-2">
          Captain, buddy to a younger player, young referee and other roles. Each one earns points and a badge the player and their family can see.
        </p>
      </div>
      <LeadersAdmin
        teams={teams}
        team={team}
        players={players}
        buddies={((everyone || []) as P[]).map(pick)}
        roles={roles.filter((r) => r.active)}
        entries={(log || []) as RoleEntry[]}
        today={today}
        preselect={searchParams.player || null}
      />
      {isAdmin && <RolesAdmin roles={roles} summary={(summary || []) as RoleSummary[]} />}
    </div>
  )
}
