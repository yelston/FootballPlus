import Link from 'next/link'
import { redirect } from 'next/navigation'
import { QrCode, Plus, Lock, ChevronRight, Star, Target, ClipboardList, CalendarDays, Trophy, BookHeart, HeartPulse, Sprout } from 'lucide-react'
import { createClient } from '@/lib/supabase/server'
import { untyped } from '@/lib/checkin/db'
import { fmt, type TeamGoal } from '@/lib/points'
import { GoalCard } from '@/components/points/GoalCard'
import type { FamilySurvey } from '@/lib/surveys'
import { dayLabel, itemTitle, reasonLabel, timeRange, type FamilyItem } from '@/lib/schedule'
import { todayInSingapore } from '@/lib/checkin/time'
import { getFamily, getParentMode, playerName } from '@/lib/family'
import { StatusChip } from '@/components/fp'
import { RemindersPrompt } from '@/components/push/RemindersPrompt'
import { groupFamilyStories, type FamilyStoryRow } from '@/lib/stories'
import type { FamilyWemwbs, StayBallot, StayProgress } from '@/lib/stay'

export default async function FamilyHomePage() {
  const [{ players, links, isStaff }, parent] = await Promise.all([getFamily(), getParentMode()])

  if (links.length === 0) redirect(isStaff ? '/' : '/join')

  const waiting = links.filter((l) => l.status !== 'confirmed')

  // Superhero points (036). Missing function = no points shown.
  const db = untyped(createClient())
  const totals = new Map<string, number>()
  // Home skill challenges (039) still to show the coach. Missing function = no section.
  const toTry = new Map<string, number>()
  await Promise.all(
    players.map(async (p) => {
      const [{ data }, { data: ch }] = await Promise.all([
        db.rpc('player_points', { p_player_id: p.player_id }),
        db.rpc('family_challenges', { p_player_id: p.player_id }),
      ])
      if (data) totals.set(p.player_id, (data as { total: number }).total)
      if (ch) toTry.set(p.player_id, (ch as { status: string }[]).filter((c) => c.status !== 'checked').length)
    })
  )
  const challengeKids = players.filter((p) => (toTry.get(p.player_id) || 0) > 0)
  // Team goals (037) for the children's teams and the whole club.
  const { data: goalRows } = await db.rpc('team_goals_progress')
  const goals = (goalRows || []) as TeamGoal[]
  // Open surveys still to answer (040). Missing function = none.
  const { data: surveyRows } = await db.rpc('family_surveys')
  const surveys = ((surveyRows || []) as FamilySurvey[]).filter((s) => !s.answered)
  // Coming up (043): the next session per child and the next match. Missing function = none.
  const { data: upcomingRows } = await db.rpc('family_upcoming', { p_days: 21 })
  const upcoming = ((upcomingRows || []) as FamilyItem[]).filter((i) => !i.cancelled)
  const today = todayInSingapore()
  const nextPerChild = players
    .map((p) => upcoming.find((i) => i.player_id === p.player_id))
    .filter((i): i is FamilyItem => !!i)
  const nextMatch = upcoming.find((i) => i.kind === 'match' && !nextPerChild.includes(i))
  const coming = nextMatch ? [...nextPerChild, nextMatch] : nextPerChild
  // Value stories (045): the newest one not everyone has read. Missing function = none.
  const { data: storyRows } = await db.rpc('family_stories')
  const stories = groupFamilyStories((storyRows || []) as FamilyStoryRow[])
  const nextStory = stories.find((s) => s.kids.some((k) => !k.done))
  // STAY wellbeing check (047) due for any child. Missing function = none.
  const { data: wemRows } = await db.rpc('family_wemwbs')
  const wemwbs = (wemRows || []) as FamilyWemwbs[]
  // My STAY (049): progress in the current window, and captain ballots. Missing function = none.
  const [{ data: stayRows }, { data: ballotRows }] = await Promise.all([db.rpc('family_stay_progress'), db.rpc('family_stay_ballots')])
  const stay = (stayRows || []) as StayProgress[]
  const ballots = (ballotRows || []) as StayBallot[]

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-4xl text-fp-ink">Hi there</h1>
        <p className="mt-1 text-[15px] text-fp-ink-2">Scan the QR on your coach&apos;s phone when you arrive.</p>
      </div>

      {players.length > 0 && (
        <Link
          href="/scan"
          className="flex min-h-[176px] w-full flex-col items-center justify-center gap-3 rounded-[24px] bg-fp-red-press text-white shadow-sm active:bg-fp-red-dark"
        >
          <QrCode className="h-14 w-14" strokeWidth={1.75} />
          <span className="font-display text-4xl leading-none">Scan to check in</span>
          <span className="text-sm font-medium opacity-90">Point at the QR on your coach&apos;s phone</span>
        </Link>
      )}

      {players.length > 0 && <RemindersPrompt href="/family/reminders" />}

      {coming.length > 0 && (
        <section>
          <h2 className="mb-2 px-1 text-xs font-semibold uppercase tracking-wide text-fp-ink-3">Coming up</h2>
          <ul className="divide-y divide-fp-line overflow-hidden rounded-card bg-card">
            {coming.map((i) => (
              <li key={`${i.player_id}:${i.item_date}:${i.kind}:${i.starts_at}`}>
                <Link href="/family/schedule" className="flex min-h-[64px] items-center gap-3 px-4 py-3">
                  {i.kind === 'match' ? <Trophy className="h-5 w-5 shrink-0 text-primary" /> : <CalendarDays className="h-5 w-5 shrink-0 text-primary" />}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-semibold text-fp-ink">
                      {dayLabel(i.item_date, today)} · {itemTitle(i)}
                    </span>
                    <span className="block truncate text-sm text-fp-ink-2">
                      {i.absence_reason
                        ? `${i.preferred_name || i.first_name} can't come · ${reasonLabel[i.absence_reason]}`
                        : [players.length > 1 ? i.preferred_name || i.first_name : null, timeRange(i.starts_at, i.ends_at), i.location].filter(Boolean).join(' · ')}
                    </span>
                  </span>
                  <ChevronRight className="h-4 w-4 text-fp-ink-3" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {players.length > 0 && (
        <section>
          <h2 className="mb-2 px-1 text-xs font-semibold uppercase tracking-wide text-fp-ink-3">Players</h2>
          <ul className="divide-y divide-fp-line overflow-hidden rounded-card bg-card">
            {players.map((p) => (
              <li key={p.player_id}>
                <Link
                  href={totals.has(p.player_id) ? `/family/points/${p.player_id}` : '/family'}
                  className="flex min-h-[64px] items-center justify-between gap-3 px-4 py-3"
                >
                  <div className="min-w-0">
                    <p className="truncate text-[15px] font-semibold text-fp-ink">
                      {playerName(p)} {p.last_name}
                    </p>
                    <p className="truncate text-sm text-fp-ink-2">{p.team_names.join(' · ') || 'No team yet'}</p>
                  </div>
                  {totals.has(p.player_id) && (
                    <span className="flex shrink-0 items-center gap-1.5">
                      <Star className="h-5 w-5 fill-[#FFC93C] text-[#FFC93C]" />
                      <span className="font-display text-2xl text-fp-ink">{fmt(totals.get(p.player_id) || 0)}</span>
                      <ChevronRight className="h-4 w-4 text-fp-ink-3" />
                    </span>
                  )}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {stay.length > 0 && (
        <section>
          <h2 className="mb-2 px-1 text-xs font-semibold uppercase tracking-wide text-fp-ink-3">My STAY</h2>
          <ul className="divide-y divide-fp-line overflow-hidden rounded-card bg-card">
            {stay.map((s) => {
              const vote = ballots.some((b) => b.voter_id === s.player_id && Object.keys(b.votes).length < 2)
              return (
                <li key={s.player_id}>
                  <Link href={`/family/stay/${s.player_id}`} className="flex min-h-[64px] items-center gap-3 px-4 py-3">
                    <Sprout className="h-5 w-5 shrink-0 text-primary" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px] font-semibold text-fp-ink">
                        {s.first_name} · {s.window_label}
                      </span>
                      <span className="block truncate text-sm text-fp-ink-2">
                        {vote ? 'Captain vote open · ' : ''}
                        {s.attended} of {s.sessions} sessions, {s.award_level}% needed
                      </span>
                    </span>
                    <ChevronRight className="h-4 w-4 text-fp-ink-3" />
                  </Link>
                </li>
              )
            })}
          </ul>
        </section>
      )}

      {wemwbs.length > 0 && (
        <section>
          <h2 className="mb-2 px-1 text-xs font-semibold uppercase tracking-wide text-fp-ink-3">STAY wellbeing check</h2>
          <ul className="divide-y divide-fp-line overflow-hidden rounded-card bg-card">
            {wemwbs.map((w) => (
              <li key={w.player_id}>
                <Link href={`/family/wellbeing/${w.player_id}`} className="flex min-h-[64px] items-center gap-3 px-4 py-3">
                  <HeartPulse className="h-5 w-5 shrink-0 text-primary" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-semibold text-fp-ink">For {w.preferred_name || w.first_name}</span>
                    <span className="block truncate text-sm text-fp-ink-2">{w.round_label || 'When you join'} · about 3 minutes</span>
                  </span>
                  <ChevronRight className="h-4 w-4 text-fp-ink-3" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {surveys.length > 0 && (
        <section>
          <h2 className="mb-2 px-1 text-xs font-semibold uppercase tracking-wide text-fp-ink-3">Surveys</h2>
          <ul className="divide-y divide-fp-line overflow-hidden rounded-card bg-card">
            {surveys.map((s) => (
              <li key={`${s.survey_id}:${s.player_id}`}>
                <Link href={`/family/surveys/${s.survey_id}/${s.player_id}`} className="flex min-h-[64px] items-center gap-3 px-4 py-3">
                  <ClipboardList className="h-5 w-5 shrink-0 text-primary" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-semibold text-fp-ink">{s.title}</span>
                    <span className="block truncate text-sm text-fp-ink-2">
                      {s.answer_as === 'parent' ? `For a parent, about ${s.preferred_name || s.first_name}` : `For ${s.preferred_name || s.first_name}`} · {s.question_count} questions
                    </span>
                  </span>
                  <ChevronRight className="h-4 w-4 text-fp-ink-3" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {stories.length > 0 && (
        <section>
          <h2 className="mb-2 px-1 text-xs font-semibold uppercase tracking-wide text-fp-ink-3">Stories</h2>
          <Link href={nextStory ? `/family/stories/${nextStory.story_id}` : '/family/stories'} className="flex min-h-[64px] items-center gap-3 rounded-card bg-card px-4 py-3">
            <BookHeart className="h-5 w-5 shrink-0 text-primary" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[15px] font-semibold text-fp-ink">{nextStory ? nextStory.title : 'All read. Well done!'}</span>
              <span className="block truncate text-sm text-fp-ink-2">{nextStory ? [nextStory.value_tag, 'Read it together'].filter(Boolean).join(' · ') : 'See all stories'}</span>
            </span>
            <ChevronRight className="h-4 w-4 text-fp-ink-3" />
          </Link>
        </section>
      )}

      {challengeKids.length > 0 && (
        <section>
          <h2 className="mb-2 px-1 text-xs font-semibold uppercase tracking-wide text-fp-ink-3">Skill challenges</h2>
          <ul className="divide-y divide-fp-line overflow-hidden rounded-card bg-card">
            {challengeKids.map((p) => (
              <li key={p.player_id}>
                <Link href={`/family/challenges/${p.player_id}`} className="flex min-h-[64px] items-center gap-3 px-4 py-3">
                  <Target className="h-5 w-5 shrink-0 text-primary" />
                  <span className="min-w-0 flex-1 truncate text-[15px] font-semibold text-fp-ink">
                    {challengeKids.length > 1 ? `${playerName(p)}: ` : ''}
                    {toTry.get(p.player_id)} to try at home
                  </span>
                  <ChevronRight className="h-4 w-4 text-fp-ink-3" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {goals.length > 0 && (
        <section className="space-y-2">
          <h2 className="px-1 text-xs font-semibold uppercase tracking-wide text-fp-ink-3">Team goals</h2>
          {goals.map((g) => (
            <GoalCard key={g.id} goal={g} />
          ))}
        </section>
      )}

      {waiting.length > 0 && (
        <section>
          <h2 className="mb-2 px-1 text-xs font-semibold uppercase tracking-wide text-fp-ink-3">Waiting for the coach</h2>
          <ul className="divide-y divide-fp-line overflow-hidden rounded-card bg-card">
            {waiting.map((l) => (
              <li key={l.link_id} className="flex min-h-[64px] items-center justify-between gap-3 px-4 py-3">
                <div className="min-w-0">
                  <p className="truncate text-[15px] font-semibold text-fp-ink">
                    {l.child_first_name} {l.child_last_name}
                  </p>
                  <p className="truncate text-sm text-fp-ink-2">{l.team_name}</p>
                </div>
                {l.status === 'pending' ? (
                  <StatusChip status="pending" label="Waiting" />
                ) : (
                  <StatusChip status="absent" label="Not confirmed" />
                )}
              </li>
            ))}
          </ul>
          <p className="mt-2 px-1 text-sm text-fp-ink-3">
            Your coach checks each child before they can check in. If it says not confirmed, have a word with your coach.
          </p>
        </section>
      )}

      {!parent.has_pin && (
        <Link href="/family/parent" className="block rounded-card bg-status-late-bg p-4">
          <p className="text-[15px] font-bold text-status-late">Set a parent PIN</p>
          <p className="mt-1 text-sm text-fp-ink-2">
            So children using this login can&apos;t add or change things. Takes 10 seconds.
          </p>
        </Link>
      )}

      <Link
        href="/family/parent"
        className="flex min-h-[56px] items-center justify-between gap-3 rounded-card bg-card px-4 py-3"
      >
        <span className="flex items-center gap-3 text-[15px] font-semibold text-fp-ink">
          <Lock className="h-5 w-5 text-fp-ink-2" /> Parent mode
        </span>
        <ChevronRight className="h-5 w-5 text-fp-ink-3" />
      </Link>

      <Link
        href="/join"
        className="flex h-12 items-center justify-center gap-2 rounded-xl border border-fp-line bg-card text-sm font-semibold text-fp-ink"
      >
        <Plus className="h-4 w-4" /> Add another child or team
      </Link>
    </div>
  )
}
