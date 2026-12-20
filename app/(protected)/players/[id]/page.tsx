import { differenceInYears, format, subDays } from 'date-fns'
import { redirect, notFound } from 'next/navigation'
import { getCurrentUser, getUserAssignedTeamIds } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { PlayerBackButton } from '@/components/players/PlayerBackButton'
import { PlayerDetailActions } from '@/components/players/PlayerDetailActions'
import { PlayerDetailTabs } from '@/components/players/PlayerDetailTabs'
import { ChampionsPanel, type ChampionRecord } from '@/components/players/ChampionsPanel'
import { untyped } from '@/lib/checkin/db'
import { LatestReviewCard } from '@/components/reviews/LatestReviewCard'
import type { ReviewEntry } from '@/lib/reviews'
import { PointsHistory } from '@/components/points/PointsHistory'
import { WellbeingCard, type WellbeingRow } from '@/components/wellbeing/WellbeingCard'
import { BadgesCard } from '@/components/leadership/BadgesCard'
import type { Badge } from '@/lib/leadership'
import type { PlayerPoints } from '@/lib/points'
import type { PlayerDetailViewModel, LiteracySession, PlayerNote } from '@/types/player'
import type { Database } from '@/types/database'

type AttendanceRow = {
  date: string
  points: number
  status?: 'attended' | 'excused' | 'absent'
}
type PlayerRow = Database['public']['Tables']['players']['Row']
type LiteracySessionRow = Database['public']['Tables']['literacy_sessions']['Row']
type PlayerTeamEntry = { teamId: string; teams: { id: string; name: string } | null }

export default async function PlayerDetailPage({
  params,
  searchParams,
}: {
  params: { id: string }
  searchParams: { [key: string]: string | string[] | undefined }
}) {
  const user = await getCurrentUser()

  if (!user) {
    redirect('/login')
  }

  const isUnrestricted = user.role === 'admin' || user.role === 'board'
  const canEdit = user.role === 'admin' || user.role === 'coach' || user.role === 'staff'
  const canViewSensitive = canEdit

  const q = typeof searchParams.q === 'string' ? searchParams.q : ''
  const team = typeof searchParams.team === 'string' ? searchParams.team : ''
  const position = typeof searchParams.position === 'string' ? searchParams.position : ''

  const fallbackQuery = new URLSearchParams()
  if (q) fallbackQuery.set('q', q)
  if (team) fallbackQuery.set('team', team)
  if (position) fallbackQuery.set('position', position)
  const fallbackHref = fallbackQuery.toString()
    ? `/players?${fallbackQuery.toString()}`
    : '/players'

  const supabase = createClient()
  const last30Date = format(subDays(new Date(), 30), 'yyyy-MM-dd')

  const [
    { data: playerData },
    { data: last30Attendance },
    { data: latestAttendance },
    { data: sessionsData },
    { data: notesData },
  ] = await Promise.all([
    (supabase.from('players').select('*, player_teams(teamId, teams(id, name)), houses(id, name)').eq('id', params.id).single() as any),
    supabase
      .from('attendance')
      .select('date, points, status')
      .eq('playerId', params.id)
      .gte('date', last30Date)
      .returns<AttendanceRow[]>(),
    supabase
      .from('attendance')
      .select('date, points, status')
      .eq('playerId', params.id)
      .eq('status', 'attended')
      .order('date', { ascending: false })
      .limit(1)
      .returns<AttendanceRow[]>(),
    supabase
      .from('literacy_sessions')
      .select('*')
      .eq('playerId', params.id)
      .order('date', { ascending: true })
      .order('createdAt', { ascending: true })
      .returns<LiteracySessionRow[]>(),
    (supabase as any)
      .from('player_notes')
      .select('*')
      .eq('playerId', params.id)
      .order('date', { ascending: false })
      .order('createdAt', { ascending: false }),
  ])

  const player = playerData as (PlayerRow & { player_teams: PlayerTeamEntry[] }) | null

  if (!player) {
    notFound()
  }

  if (!isUnrestricted) {
    const assignedTeamIds = await getUserAssignedTeamIds(user.id)
    const playerTeamIds = (player.player_teams || []).map((pt) => pt.teamId)
    const hasAccess = playerTeamIds.some((tid) => assignedTeamIds.includes(tid))
    if (!hasAccess) {
      notFound()
    }
  }

  const age = differenceInYears(new Date(), new Date(player.dob))
  const attendanceRows = last30Attendance || []
  const attendedRows = attendanceRows.filter((row) => (row.status ?? 'attended') === 'attended')
  const last30Total = attendanceRows.length
  const last30Attended = attendedRows.length
  const last30Pct = last30Total > 0 ? Math.round((last30Attended / last30Total) * 100) : 0
  const lastAttendanceDate =
    latestAttendance && latestAttendance.length > 0 ? latestAttendance[0].date : null

  const rawSessions = sessionsData || []
  const literacySessions: LiteracySession[] = rawSessions.map((s, i) => ({
    id: s.id,
    playerId: s.playerId,
    sessionNumber: i + 1,
    date: s.date,
    phonics: s.phonics,
    sightwords: s.sightwords,
    readers: s.readers,
    notes: s.notes,
    loggedByUserId: s.loggedByUserId,
    createdAt: s.createdAt,
    updatedAt: s.updatedAt,
  }))

  const teams = (player.player_teams ?? [])
    .map((pt) => pt.teams)
    .filter((t): t is { id: string; name: string } => t !== null)

  const house = ((player as any).houses as { id: string; name: string } | null) ?? null

  const playerNotes: PlayerNote[] = (notesData || []).map((n: any) => ({
    id: n.id,
    playerId: n.playerId,
    date: n.date,
    notes: n.notes,
    loggedByUserId: n.loggedByUserId,
    createdAt: n.createdAt,
    updatedAt: n.updatedAt,
  }))

  const viewModel: PlayerDetailViewModel = {
    ...player,
    teams,
    house,
    attendanceSummary: {
      last30DaysTotalSessions: last30Total,
      last30DaysAttendedSessions: last30Attended,
      last30DaysAttendancePct: last30Pct,
      lastAttendanceDate,
    },
    literacySessions,
    playerNotes,
  }

  // Champions (029): RLS shows the row only to admins and the child's own mentor.
  const isAdmin = user.role === 'admin'
  const { data: champRow } = await untyped(supabase)
    .from('player_champions')
    .select('active, mentor_id, start_date, ended_on')
    .eq('player_id', player.id)
    .maybeSingle()
  const champ = champRow as { active: boolean; mentor_id: string | null; start_date: string | null; ended_on: string | null } | null
  const showChampions = isAdmin || !!champ
  let staffList: { id: string; name: string }[] = []
  if (showChampions) {
    const { data: staffRows } = await supabase.from('users').select('id, name').order('name')
    staffList = (staffRows || []) as { id: string; name: string }[]
  }
  const champion: ChampionRecord | null = champ
    ? {
        active: champ.active,
        mentorId: champ.mentor_id,
        mentorName: staffList.find((s) => s.id === champ.mentor_id)?.name || null,
        startDate: champ.start_date,
        endedOn: champ.ended_on,
      }
    : null

  // Coach reviews (035). Until 035 is run the function is missing and the card is hidden.
  const { data: reviewRows, error: reviewError } = await untyped(supabase).rpc('player_review_history', { p_player_id: player.id })
  const reviews = (reviewRows || []) as ReviewEntry[]
  // Superhero points (036). Missing function = no card.
  const { data: pointsData } = await untyped(supabase).rpc('player_points', { p_player_id: player.id })
  // Wellbeing (041). RLS limits rows to admins, the mentor and the team's staff. Missing function = no card.
  const { data: wellbeingRows } = await untyped(supabase).rpc('player_wellbeing', { p_player_id: player.id })
  const { data: badgeRows } = await untyped(supabase).rpc('player_badges', { p_player_id: player.id }) // 046

  return (
    <div>
      <PlayerDetailTabs
        viewModel={viewModel}
        age={age}
        canViewSensitive={canViewSensitive}
        canEdit={canEdit}
        start={<PlayerBackButton fallbackHref={fallbackHref} />}
        end={canEdit && (
          <PlayerDetailActions
            playerId={player.id}
            playerName={`${player.firstName} ${player.lastName}`}
            fallbackHref={fallbackHref}
          />
        )}
      />
      {showChampions && (
        <ChampionsPanel playerId={player.id} record={champion} canEdit={isAdmin} staff={staffList} />
      )}
      {pointsData && (
        <div id="points" className="mt-4">
          <PointsHistory data={pointsData as PlayerPoints} name={player.preferredName || player.firstName} />
        </div>
      )}
      <BadgesCard badges={(badgeRows || []) as Badge[]} playerId={player.id} />
      <WellbeingCard rows={(wellbeingRows || []) as WellbeingRow[]} name={player.preferredName || player.firstName} />
      {!reviewError && <LatestReviewCard playerId={player.id} latest={reviews[0] || null} count={reviews.length} />}
    </div>
  )
}
