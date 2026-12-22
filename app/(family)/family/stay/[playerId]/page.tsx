import Link from 'next/link'
import { Check, ChevronLeft, Megaphone } from 'lucide-react'
import { createClient } from '@/lib/supabase/server'
import { untyped } from '@/lib/checkin/db'
import { StayBallotForm } from '@/components/stay/StayBallotForm'
import { shoutoutLabel, shortDate, type StayBallot, type StayProgress, type StayTeamPoints } from '@/lib/stay'

export const dynamic = 'force-dynamic'

/** My STAY (049): own progress towards the window award, the team's STAY points, shout-outs, captain vote. */
export default async function MyStayPage({ params }: { params: { playerId: string } }) {
  const db = untyped(createClient())
  const [{ data: progressRows }, { data: team }, { data: ballotRows }] = await Promise.all([
    db.rpc('family_stay_progress'),
    db.rpc('family_stay_team', { p_player_id: params.playerId }),
    db.rpc('family_stay_ballots'),
  ])
  const me = ((progressRows || []) as StayProgress[]).find((p) => p.player_id === params.playerId)
  const t = team as StayTeamPoints | null
  const ballot = ((ballotRows || []) as StayBallot[]).find((b) => b.voter_id === params.playerId)
  const back = (
    <Link href="/family" className="inline-flex items-center gap-1 text-sm font-semibold text-fp-ink-2">
      <ChevronLeft className="h-4 w-4" /> Home
    </Link>
  )
  if (!me && !t) {
    return (
      <div className="space-y-4">
        {back}
        <p className="rounded-card bg-card px-4 py-4 text-sm text-fp-ink-2">No STAY window has started yet.</p>
      </div>
    )
  }
  const pct = me && me.sessions ? Math.min(100, Math.round((100 * me.attended) / me.sessions)) : 0

  return (
    <div className="space-y-4">
      {back}
      <div>
        <h1 className="font-display text-4xl text-fp-ink">My STAY</h1>
        {me && (
          <p className="mt-1 text-[15px] text-fp-ink-2">
            {me.first_name} · {me.window_label}
            {me.finals_on ? ` · finals ${shortDate(me.finals_on)}` : ''}
          </p>
        )}
      </div>

      {me && (
        <section className="rounded-card bg-card p-5">
          <p className="text-[13px] font-semibold text-fp-ink-2">Window award</p>
          <p className="mt-1 font-display text-4xl text-fp-ink">
            {me.attended} of {me.sessions} sessions
          </p>
          <p className="text-[15px] text-fp-ink-2">{me.award_level}% needed{me.sessions ? ` (${me.needed} of ${me.sessions} so far)` : ''}</p>
          <div className="mt-3 h-3 overflow-hidden rounded-full bg-[#EDEDEB]">
            <div className={`h-full rounded-full ${me.reached ? 'bg-status-present' : 'bg-primary'}`} style={{ width: `${pct}%` }} />
          </div>
          <p className="mt-2 text-sm font-semibold text-fp-ink">
            {me.reached ? 'On track for the award. Keep coming!' : me.roles > 0 ? 'Your role already earns the award.' : 'Every session counts.'}
          </p>
          <p className="mt-1 text-[12px] text-fp-ink-3">Counts weekly sessions in the 6 weeks before match day 1, match days and finals day.</p>
        </section>
      )}

      {ballot && <StayBallotForm ballot={ballot} />}

      {t && (
        <section className="space-y-3 rounded-card bg-card p-5">
          <div className="flex items-baseline justify-between">
            <h2 className="text-[17px] font-bold text-fp-ink">{t.team_name} STAY points</h2>
            <span className="font-display text-3xl text-fp-ink">{t.total}</span>
          </div>
          <ul className="space-y-2 text-sm">
            <li className="flex justify-between gap-2">
              <span className="text-fp-ink">
                Huddle and reflection
                <span className="block text-[12px] text-fp-ink-2">
                  {t.huddles.days.filter((d) => d.huddle && d.reflection).length} of {t.huddles.days.length} match days
                </span>
              </span>
              <b>+{t.huddles.points}</b>
            </li>
            <li className="flex justify-between gap-2">
              <span className="text-fp-ink">
                5 players with 3+ weekly sessions
                <span className="block text-[12px] text-fp-ink-2">{t.weekly.reached} of 5 players have reached 3 sessions</span>
              </span>
              <b>+{t.weekly.points}</b>
            </li>
            <li className="flex justify-between gap-2">
              <span className="text-fp-ink">
                Both wellbeing checks
                <span className="block text-[12px] text-fp-ink-2">
                  {t.surveys.done} of {t.surveys.squad} done{t.surveys.todo.length ? ` · still to do: ${t.surveys.todo.join(', ')}` : ''}
                </span>
              </span>
              <b>+{t.surveys.points}</b>
            </li>
            <li className="flex justify-between gap-2">
              <span className="text-fp-ink">
                New friends
                <span className="block text-[12px] text-fp-ink-2">{t.friends.names.length ? t.friends.names.join(', ') : 'None yet'}</span>
              </span>
              <b>+{t.friends.points}</b>
            </li>
          </ul>
        </section>
      )}

      {t && t.shoutouts.length > 0 && (
        <section className="space-y-2 rounded-card bg-card p-5">
          <h2 className="flex items-center gap-2 text-[17px] font-bold text-fp-ink">
            <Megaphone className="h-5 w-5 text-primary" /> Shout-outs
          </h2>
          <ul className="space-y-1.5 text-sm">
            {t.shoutouts.map((s) => (
              <li key={s.id} className="flex items-start gap-2">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-status-present" />
                <span>
                  <b className="text-fp-ink">{s.name}</b> <span className="text-fp-ink-2">· {shoutoutLabel(s.reason)} · {shortDate(s.given_on)}</span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
