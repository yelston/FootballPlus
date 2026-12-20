import Image from 'next/image'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { BookOpen, CalendarDays, ChevronRight, NotebookPen, Search, Star, Target, Users } from 'lucide-react'
import { getCurrentUser } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { untyped } from '@/lib/checkin/db'
import { todayColour, todayLabel } from '@/lib/checkin/colour'
import { agoLabel, getTodayTeams } from '@/lib/checkin/today'
import { QrCard } from '@/components/coach/QrCard'
import { TeamRow } from '@/components/coach/TeamRow'
import { ConfirmList } from '@/components/coach/ConfirmList'
import { getSessionsToConfirm } from '@/lib/checkin/toConfirm'
import { FollowUps } from '@/components/coach/FollowUps'
import { getOpenFollowUps } from '@/lib/checkin/followUps'
import { todayInSingapore } from '@/lib/checkin/time'

export const dynamic = 'force-dynamic'

/**
 * Coach home (check-in v2, approved 19 Dec 2026): the one QR is the focus, then
 * my teams, then everyone else folded into one line. Checking a player in by name
 * is rare, so it's a small link at the bottom.
 */
export default async function CoachHomePage() {
  const user = await getCurrentUser()
  if (!user) redirect('/login')

  const db = untyped(createClient())
  // Backup for the scheduled job (027): fill in absences for sessions that have ended.
  await db.rpc('close_finished_sessions')
  const [{ teams, totalIn }, { count: waitingFamilies }, { data: canStudy }] = await Promise.all([
    getTodayTeams(user.id),
    db.from('family_links').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
    // Champions study time link: admins and mentors only (030). Missing function = no link.
    db.rpc('can_run_study_time'),
  ])
  // Coach reviews due on my teams (035). Missing function = no link.
  const [{ data: reviewRows }, { data: challengeRows }] = await Promise.all([
    db.rpc('review_status'),
    // Players on my teams waiting to show a home skill challenge (039). Missing function = 0.
    db.rpc('challenges_waiting'),
  ])
  const challengesWaiting = ((challengeRows || []) as unknown[]).length
  const reviewsDue = new Set(
    ((reviewRows || []) as { player_id: string; my_team: boolean; due: boolean }[])
      .filter((r) => r.my_team && r.due)
      .map((r) => r.player_id)
  ).size

  const mine = teams.filter((t) => t.mine)
  const others = teams.filter((t) => !t.mine)
  const othersIn = others.reduce((n, t) => n + t.inCount, 0)
  const colour = todayColour()
  // Confirming belongs to the team's own staff; admins see every team.
  const confirmTeams = user.role === 'admin' ? teams : mine
  const teamNames = new Map(teams.map((t) => [t.id, t.name]))
  const [toConfirm, followUps] = await Promise.all([
    getSessionsToConfirm(
      db,
      confirmTeams.map((t) => t.id),
      teamNames
    ),
    // Missed 2 in a row (028). Until 028 is run, the table is missing and this is empty.
    getOpenFollowUps(db, teamNames),
  ])

  return (
    <div className="mx-auto flex min-h-[calc(100dvh-7rem)] max-w-md flex-col gap-3 pb-4">
      <div className="flex items-center gap-3">
        <Image src="/images/logo/FP Logo.png" alt="Football Plus" width={48} height={34} className="h-[34px] w-auto" />
        <div>
          <p className="text-[13px] font-semibold text-fp-ink-2">{todayLabel()}</p>
          <h1 className="font-display text-[34px] text-fp-ink">Check-in</h1>
        </div>
      </div>

      <QrCard colour={colour} />

      <ConfirmList sessions={toConfirm} today={todayInSingapore()} />

      <FollowUps items={followUps} />

      {mine.length > 0 && (
        <section aria-label="My teams today" className="space-y-2">
          <div className="flex items-baseline justify-between">
            <h2 className="text-xs font-bold uppercase tracking-wide text-fp-ink-3">My teams today</h2>
            <span className="text-[13px] text-fp-ink-2">
              <b className="text-fp-ink">{totalIn}</b> in across all teams
            </span>
          </div>
          <ul className="rounded-[18px] bg-card">
            {mine.map((t) => (
              <TeamRow
                key={t.id}
                team={t}
                subtitle={t.inCount > 0 ? `Last in ${agoLabel(t.lastInAt)}` : 'No one in yet'}
              />
            ))}
          </ul>
        </section>
      )}

      {others.length > 0 && (
        <Link
          href="/coach/teams"
          className="flex min-h-[52px] items-center gap-3 rounded-[18px] bg-card px-4 text-sm font-semibold text-fp-ink-2"
        >
          <span className="flex-1">
            {mine.length > 0 ? `${others.length} other teams` : `All ${others.length} teams`} · {othersIn}{' '}
            {othersIn === 1 ? 'player' : 'players'} checked in
          </span>
          <ChevronRight className="h-[18px] w-[18px] text-fp-ink-3" />
        </Link>
      )}

      <div className="flex-1" />
      <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-1">
        <Link
          href="/coach/find"
          className="flex min-h-[44px] items-center gap-1.5 text-sm font-semibold text-fp-ink-2 underline underline-offset-2"
        >
          <Search className="h-4 w-4" /> Check player by name
        </Link>
        {canStudy === true && (
          <Link
            href="/coach/study"
            className="flex min-h-[44px] items-center gap-1.5 text-sm font-semibold text-fp-ink-2 underline underline-offset-2"
          >
            <BookOpen className="h-4 w-4" /> Study time
          </Link>
        )}
        <Link
          href="/coach/families"
          className="flex min-h-[44px] items-center gap-1.5 text-sm font-semibold text-fp-ink-2 underline underline-offset-2"
        >
          <Users className="h-4 w-4" /> Families
          {(waitingFamilies || 0) > 0 && (
            <span className="rounded-full bg-primary px-2 py-0.5 text-xs font-bold text-white no-underline">
              {waitingFamilies}
            </span>
          )}
        </Link>
        <Link
          href="/points"
          className="flex min-h-[44px] items-center gap-1.5 text-sm font-semibold text-fp-ink-2 underline underline-offset-2"
        >
          <Star className="h-4 w-4" /> Points
        </Link>
        <Link
          href="/schedule"
          className="flex min-h-[44px] items-center gap-1.5 text-sm font-semibold text-fp-ink-2 underline underline-offset-2"
        >
          <CalendarDays className="h-4 w-4" /> Schedule
        </Link>
        <Link
          href="/challenges"
          className="flex min-h-[44px] items-center gap-1.5 text-sm font-semibold text-fp-ink-2 underline underline-offset-2"
        >
          <Target className="h-4 w-4" /> Challenges
          {challengesWaiting > 0 && (
            <span className="rounded-full bg-primary px-2 py-0.5 text-xs font-bold text-white no-underline">{challengesWaiting} to see</span>
          )}
        </Link>
        <Link
          href="/reviews"
          className="flex min-h-[44px] items-center gap-1.5 text-sm font-semibold text-fp-ink-2 underline underline-offset-2"
        >
          <NotebookPen className="h-4 w-4" /> Reviews
          {reviewsDue > 0 && (
            <span className="rounded-full bg-primary px-2 py-0.5 text-xs font-bold text-white no-underline">{reviewsDue} due</span>
          )}
        </Link>
      </div>
    </div>
  )
}
