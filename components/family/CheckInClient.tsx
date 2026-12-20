'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { Check, Loader2 } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { untyped } from '@/lib/checkin/db'
import type { DayColour } from '@/lib/checkin/colour'
import { FP_TIME_ZONE, formatTime } from '@/lib/checkin/time'
import type { FamilyPlayer } from '@/lib/family'
import { cn } from '@/lib/utils'
import { WellbeingAsk } from '@/components/wellbeing/WellbeingAsk'

export type PlayerTeam = { id: string; name: string; checkingIn: number }
/** Stands in for a team id when a Champion picks study time (030). */
export const STUDY_TIME = 'study-time'

type Result = {
  session_id: string | null
  result: 'ok' | 'duplicate' | 'bad_code' | 'not_allowed' | 'no_team' | 'outside_window' | 'rate_limited'
  team_name: string | null
  checkin_status: 'present' | 'late' | null
  checked_in_at: string | null
}

type Done = { name: string; team: string; at: string | null; already: boolean; playerId: string; sessionId: string | null; first: string }

const ASK = 'Ask your coach to check you in.'
const messages: Record<Exclude<Result['result'], 'ok' | 'duplicate'>, string> = {
  bad_code: 'That code has changed. Scan the QR again, or ask your coach to check you in.',
  not_allowed: `This player isn't linked to your login yet. ${ASK}`,
  no_team: `This player isn't on that team. ${ASK}`,
  outside_window: `Check-in has closed for today. ${ASK}`,
  rate_limited: `Too many tries. ${ASK}`,
}

function first(p: FamilyPlayer) {
  return p.preferred_name || p.first_name
}

/**
 * After scanning the shared QR (check-in v2, 19 Dec 2026). One player on one team
 * is checked in straight away; a player on two teams picks which (mockup F);
 * siblings tick who's here (mockup H). Ends on "You're in" in today's colour (G).
 */
export function CheckInClient({
  code,
  players,
  teams,
  colour,
}: {
  code: string
  players: FamilyPlayer[]
  teams: Record<string, PlayerTeam[]>
  colour: DayColour
}) {
  const db = useMemo(() => untyped(createClient()), [])
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<Done[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const autoRan = useRef(false)

  // Siblings screen: who's here, and which team for anyone on two.
  const onTeams = players.filter((p) => (teams[p.player_id] || []).length > 0)
  const [picked, setPicked] = useState<Record<string, string | null>>(() =>
    Object.fromEntries(onTeams.map((p) => [p.player_id, (teams[p.player_id] || [])[0]?.id ?? null]))
  )

  async function run(list: { player: FamilyPlayer; teamId: string }[]) {
    setBusy(true)
    setError(null)
    const ok: Done[] = []
    const failed: string[] = []
    for (const { player, teamId } of list) {
      const { data, error: err } =
        teamId === STUDY_TIME
          ? await db.rpc('check_in_study', { p_code: code, p_player_id: player.player_id })
          : await db.rpc('check_in_team', { p_code: code, p_player_id: player.player_id, p_team_id: teamId })
      const row = (Array.isArray(data) ? data[0] : data) as Result | undefined
      if (!err && row && (row.result === 'ok' || row.result === 'duplicate')) {
        ok.push({
          name: `${first(player)} ${player.last_name}`,
          team: row.team_name || teams[player.player_id]?.find((t) => t.id === teamId)?.name || '',
          at: row.checked_in_at,
          already: row.result === 'duplicate',
          playerId: player.player_id,
          sessionId: row.session_id,
          first: first(player),
        })
      } else {
        const msg = row && row.result in messages ? messages[row.result as keyof typeof messages] : messages.bad_code
        failed.push(list.length > 1 ? `${first(player)}: ${msg}` : msg)
      }
    }
    setBusy(false)
    if (failed.length) setError(failed.join('\n'))
    if (ok.length) setDone(ok)
  }

  const single = players.length === 1 ? players[0] : null
  const singleTeams = single ? teams[single.player_id] || [] : []

  useEffect(() => {
    if (single && singleTeams.length === 1 && !autoRan.current) {
      autoRan.current = true
      run([{ player: single, teamId: singleTeams[0].id }])
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  if (done) return <YoureIn done={done} colour={colour} />

  const errorBox = error && (
    <p className="whitespace-pre-line rounded-xl bg-status-absent-bg px-4 py-3 text-[15px] font-semibold text-status-absent">
      {error}
    </p>
  )
  const footer = (
    <div className="flex gap-3">
      <Link href="/scan" className="flex h-12 flex-1 items-center justify-center rounded-xl border border-fp-line bg-card text-[15px] font-semibold text-fp-ink">
        Scan again
      </Link>
      <Link href="/family" className="flex h-12 flex-1 items-center justify-center rounded-xl bg-fp-ink text-[15px] font-semibold text-white">
        Back
      </Link>
    </div>
  )

  // One player, one team: checking in automatically.
  if (single && singleTeams.length === 1) {
    return (
      <div className="space-y-5">
        {!error && (
          <div className="flex flex-col items-center gap-3 py-16 text-fp-ink-2">
            <Loader2 className="h-10 w-10 animate-spin" />
            <p className="text-lg font-semibold">Checking in {first(single)}…</p>
          </div>
        )}
        {errorBox}
        {error && (
          <button
            type="button"
            onClick={() => run([{ player: single, teamId: singleTeams[0].id }])}
            className="h-12 w-full rounded-xl bg-primary text-[15px] font-bold text-white"
          >
            Try again
          </button>
        )}
        {footer}
      </div>
    )
  }

  // One player, two teams: pick which one (mockup F).
  if (single && singleTeams.length > 1) {
    return (
      <div className="space-y-5">
        <div>
          <h1 className="font-display text-4xl text-fp-ink">
            {singleTeams.some((t) => t.id === STUDY_TIME) ? 'What\u2019s on' : 'Which team'} today, {first(single)}?
          </h1>
          <p className="mt-1 text-[15px] text-fp-ink-2">{singleTeams.some((t) => t.id === STUDY_TIME)
              ? 'Tap what you\u2019re here for today.'
              : 'You\u2019re on two teams. Tap the one you\u2019re training with.'}</p>
        </div>
        <div className="space-y-3">
          {singleTeams.map((t) => (
            <button
              key={t.id}
              type="button"
              disabled={busy}
              onClick={() => run([{ player: single, teamId: t.id }])}
              className="flex min-h-[96px] w-full items-center gap-4 rounded-[20px] border-2 border-transparent bg-card px-5 text-left shadow-sm active:border-fp-ink disabled:opacity-60"
            >
              <span className="min-w-0 flex-1">
                <span className="block font-display text-3xl text-fp-ink">{t.name}</span>
                {t.checkingIn > 0 && (
                  <span className="mt-1 inline-flex items-center gap-1.5 rounded-full bg-status-present/10 px-2.5 py-0.5 text-[13px] font-semibold text-status-present">
                    <span className="h-1.5 w-1.5 rounded-full bg-status-present" /> {t.checkingIn} checking in now
                  </span>
                )}
              </span>
              {busy ? <Loader2 className="h-6 w-6 animate-spin text-fp-ink-3" /> : null}
            </button>
          ))}
        </div>
        {errorBox}
        {footer}
      </div>
    )
  }

  // No team at all.
  if (onTeams.length === 0) {
    return (
      <div className="space-y-5">
        <h1 className="font-display text-4xl text-fp-ink">Not on a team yet</h1>
        <p className="text-[15px] text-fp-ink-2">{ASK}</p>
        {footer}
      </div>
    )
  }

  // Siblings: tick who's here (mockup H).
  const chosen = onTeams.filter((p) => picked[p.player_id])
  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-4xl text-fp-ink">Who&apos;s here?</h1>
        <p className="mt-1 text-[15px] text-fp-ink-2">Tick everyone training now.</p>
      </div>
      <ul className="space-y-3">
        {onTeams.map((p) => {
          const pts = teams[p.player_id] || []
          const sel = picked[p.player_id]
          return (
            <li key={p.player_id} className={cn('rounded-[20px] border-2 bg-card p-4', sel ? 'border-fp-ink' : 'border-transparent')}>
              <button
                type="button"
                onClick={() => setPicked((m) => ({ ...m, [p.player_id]: sel ? null : pts[0].id }))}
                className="flex w-full items-center gap-3 text-left"
                aria-pressed={!!sel}
              >
                <span
                  className={cn(
                    'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border-2',
                    sel ? 'border-fp-ink bg-fp-ink text-white' : 'border-[#D4D4D4]'
                  )}
                >
                  {sel && <Check className="h-5 w-5" />}
                </span>
                <span className="min-w-0 flex-1 truncate text-lg font-bold text-fp-ink">
                  {first(p)} {p.last_name}
                </span>
                {pts.length === 1 && <span className="text-sm text-fp-ink-2">{pts[0].name}</span>}
              </button>
              {sel && pts.length > 1 && (
                <div className="mt-3 flex flex-wrap gap-2 pl-11">
                  {pts.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setPicked((m) => ({ ...m, [p.player_id]: t.id }))}
                      className={cn(
                        'h-10 rounded-full px-4 text-sm font-semibold',
                        sel === t.id ? 'bg-fp-ink text-white' : 'bg-fp-page text-fp-ink'
                      )}
                    >
                      {t.name}
                    </button>
                  ))}
                </div>
              )}
            </li>
          )
        })}
      </ul>
      {errorBox}
      <button
        type="button"
        disabled={busy || chosen.length === 0}
        onClick={() => run(chosen.map((p) => ({ player: p, teamId: picked[p.player_id] as string })))}
        className="flex h-14 w-full items-center justify-center gap-2 rounded-[18px] bg-primary text-lg font-bold text-white disabled:opacity-50"
      >
        {busy && <Loader2 className="h-5 w-5 animate-spin" />}
        Check in {chosen.length} {chosen.length === 1 ? 'player' : 'players'}
      </button>
      {footer}
    </div>
  )
}

/** Mockup G: full screen in today's colour with a live clock, so a screenshot can't pass. */
function YoureIn({ done, colour }: { done: Done[]; colour: DayColour }) {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000)
    return () => clearInterval(t)
  }, [])
  const clock = new Intl.DateTimeFormat('en-SG', {
    timeZone: FP_TIME_ZONE,
    hour: 'numeric',
    minute: '2-digit',
    second: '2-digit',
  }).format(now)
  const date = new Intl.DateTimeFormat('en-SG', { timeZone: FP_TIME_ZONE, weekday: 'long', day: 'numeric', month: 'short' }).format(now)

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto text-center text-white" style={{ background: colour.hex }}>
      <div className="flex min-h-full flex-col items-center justify-center gap-5 px-6 py-8">
      <span className="flex h-24 w-24 items-center justify-center rounded-full bg-white" style={{ color: colour.hex }}>
        <Check className="h-14 w-14" strokeWidth={3} />
      </span>
      <h1 className="font-display text-6xl leading-none">You&apos;re in</h1>
      <ul className="space-y-1">
        {done.map((d) => (
          <li key={d.name + d.team} className="text-xl font-bold">
            {d.name}
            <span className="block text-base font-medium opacity-90">
              {d.team}
              {d.already ? ` · already in at ${formatTime(d.at)}` : ''}
            </span>
          </li>
        ))}
      </ul>
      <div className="rounded-2xl bg-black/20 px-5 py-3">
        <p className="font-display text-5xl tabular-nums leading-none">{clock}</p>
        <p className="mt-1 text-sm font-semibold">
          {date} · Today&apos;s colour · {colour.name}
        </p>
      </div>
      <WellbeingAsk
        players={done
          .filter((d): d is Done & { sessionId: string } => !!d.sessionId)
          .map((d) => ({ playerId: d.playerId, sessionId: d.sessionId, name: d.first }))}
      />
      <p className="max-w-xs text-sm opacity-90">Show this to your coach if they ask.</p>
      <Link href="/family" className="mt-2 flex h-14 w-full max-w-xs items-center justify-center rounded-[18px] bg-white text-lg font-bold" style={{ color: colour.hex }}>
        Done
      </Link>
      </div>
    </div>
  )
}
