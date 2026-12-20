import { redirect } from 'next/navigation'
import { getCurrentUser, getUserAssignedTeamIds } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { untyped } from '@/lib/checkin/db'
import { todayInSingapore } from '@/lib/checkin/time'
import { ScheduleAdmin } from '@/components/schedule/ScheduleAdmin'
import type { ScheduleSlot, TeamItem } from '@/lib/schedule'

export const dynamic = 'force-dynamic'

/** Team schedule (043): weekly training, matches and cancelled days. Families see it on their home. */
export default async function SchedulePage({ searchParams }: { searchParams: { team?: string } }) {
  const user = await getCurrentUser()
  if (!user) redirect('/login')
  if (user.role === 'board') redirect('/reporting/monthly')
  const db = untyped(createClient())
  const [{ data: teamRows }, mine] = await Promise.all([db.from('teams').select('id, name').order('name'), getUserAssignedTeamIds(user.id)])
  const all = (teamRows || []) as { id: string; name: string }[]
  const teams = [...all.filter((t) => mine.includes(t.id)), ...all.filter((t) => !mine.includes(t.id))]
  const team = teams.find((t) => t.id === searchParams.team) || teams[0]
  if (!team) return <p className="rounded-card bg-card p-5 text-sm text-fp-ink-2">No teams yet.</p>

  const [{ data: slots, error }, { data: items }, { data: canEdit }] = await Promise.all([
    db.from('team_schedule').select('id, weekday, starts_at, ends_at, location').eq('team_id', team.id).eq('active', true).order('weekday').order('starts_at'),
    db.rpc('staff_team_upcoming', { p_team_id: team.id, p_days: 42 }),
    db.rpc('can_edit_team_schedule', { p_team_id: team.id }),
  ])
  if (error) {
    return (
      <div className="mx-auto max-w-xl rounded-card bg-card p-5">
        <p className="font-display text-2xl text-fp-ink">Schedule not set up</p>
        <p className="mt-1 text-sm text-fp-ink-2">Run database update 043 first.</p>
      </div>
    )
  }
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div>
        <h1 className="font-display text-4xl text-fp-ink md:text-5xl">Schedule</h1>
        <p className="mt-1 text-[15px] text-fp-ink-2">Families see the next session and matches on their home screen, and can tell you if their child can&apos;t come.</p>
      </div>
      <ScheduleAdmin
        teams={teams}
        team={team}
        slots={(slots || []) as ScheduleSlot[]}
        items={(items || []) as TeamItem[]}
        canEdit={canEdit === true}
        today={todayInSingapore()}
      />
    </div>
  )
}
