'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { Check } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { untyped } from '@/lib/checkin/db'
import { formatTime } from '@/lib/checkin/time'
import type { FamilyPlayer } from '@/lib/family'
import { StatusChip } from '@/components/fp'
import { Button } from '@/components/ui/button'

type Team = { id: string; name: string }

type Result = {
  result: 'ok' | 'duplicate' | 'bad_code' | 'not_allowed' | 'no_team' | 'outside_window' | 'rate_limited'
  team_name: string | null
  checkin_status: 'present' | 'late' | null
  checked_in_at: string | null
}

const messages: Record<Exclude<Result['result'], 'ok' | 'duplicate'>, string> = {
  bad_code: 'That code has changed. Scan the QR again.',
  not_allowed: "This player isn't linked to your login yet.",
  no_team: "This player isn't on that team. Ask your coach.",
  outside_window: "Today's session has finished, so check-in is closed. Your coach can still mark you.",
  rate_limited: 'Too many tries. Wait a few minutes, or ask your coach to tick you in.',
}

function name(p: FamilyPlayer) {
  return p.preferred_name || p.first_name
}

/**
 * After scanning the shared QR. A player on one team checks in for it; a player on
 * two teams picks which one they're here for (Elston, 19 Dec). A scan is final:
 * no coach confirmation needed.
 */
export function CheckInClient({
  code,
  players,
  teams,
}: {
  code: string
  players: FamilyPlayer[]
  teams: Record<string, Team[]>
}) {
  // Keyed by player id + team id, so a player can check in for both teams if needed.
  const [results, setResults] = useState<Record<string, Result | 'loading'>>({})
  const autoRan = useRef(false)

  async function checkIn(playerId: string, teamId: string) {
    const key = `${playerId}:${teamId}`
    setResults((r) => ({ ...r, [key]: 'loading' }))
    const { data, error } = await untyped(createClient()).rpc('check_in_team', {
      p_code: code,
      p_player_id: playerId,
      p_team_id: teamId,
    })
    const row = (Array.isArray(data) ? data[0] : data) as Result | undefined
    setResults((r) => ({
      ...r,
      [key]: error || !row ? { result: 'bad_code', team_name: null, checkin_status: null, checked_in_at: null } : row,
    }))
  }

  // One child on one team: check in straight away.
  useEffect(() => {
    const only = players.length === 1 ? teams[players[0].player_id] || [] : []
    if (only.length === 1 && !autoRan.current) {
      autoRan.current = true
      checkIn(players[0].player_id, only[0].id)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const anyChoice = players.some((p) => (teams[p.player_id] || []).length > 1)
  const heading = players.length > 1 ? "Who's here?" : anyChoice ? 'Which team?' : 'Checking in'

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-4xl text-fp-ink">{heading}</h1>
        {(players.length > 1 || anyChoice) && (
          <p className="mt-1 text-[15px] text-fp-ink-2">
            {anyChoice ? 'Tap the team you’re training with today.' : 'Tap each player who’s at training.'}
          </p>
        )}
      </div>

      <ul className="space-y-3">
        {players.map((p) => {
          const playerTeams = teams[p.player_id] || []
          return (
            <li key={p.player_id} className="rounded-card bg-card p-4">
              <p className="truncate text-lg font-bold text-fp-ink">
                {name(p)} {p.last_name}
              </p>
              {playerTeams.length === 0 && (
                <p className="mt-2 text-sm text-fp-ink-2">Not on a team yet. Ask your coach to add them.</p>
              )}
              <div className="mt-3 space-y-2">
                {playerTeams.map((t) => {
                  const r = results[`${p.player_id}:${t.id}`]
                  const ok = r && r !== 'loading' && (r.result === 'ok' || r.result === 'duplicate')
                  return (
                    <div key={t.id}>
                      <div className="flex items-center justify-between gap-3 rounded-xl bg-fp-page px-3 py-2.5">
                        <span className="min-w-0 truncate text-[15px] font-semibold text-fp-ink">{t.name}</span>
                        {ok ? (
                          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-status-present text-white">
                            <Check className="h-5 w-5" />
                          </span>
                        ) : (
                          <Button onClick={() => checkIn(p.player_id, t.id)} disabled={r === 'loading'} className="shrink-0">
                            {r === 'loading' ? 'Checking…' : r ? 'Try again' : 'Check in'}
                          </Button>
                        )}
                      </div>
                      {ok && (
                        <div className="mt-2 flex items-center gap-2 px-1 text-sm text-fp-ink-2">
                          <StatusChip status={r.checkin_status || 'present'} />
                          <span>
                            {r.result === 'duplicate' ? 'Already checked in' : "You're in"}
                            {r.checked_in_at ? ` at ${formatTime(r.checked_in_at)}` : ''}
                          </span>
                        </div>
                      )}
                      {r && r !== 'loading' && !ok && (
                        <p className="mt-2 rounded-xl bg-status-absent-bg px-3 py-2 text-sm font-semibold text-status-absent">
                          {messages[r.result as keyof typeof messages]}
                        </p>
                      )}
                    </div>
                  )
                })}
              </div>
            </li>
          )
        })}
      </ul>

      <div className="flex gap-3">
        <Link
          href="/scan"
          className="flex h-11 flex-1 items-center justify-center rounded-xl border border-fp-line bg-card text-sm font-semibold text-fp-ink"
        >
          Scan again
        </Link>
        <Link
          href="/family"
          className="flex h-11 flex-1 items-center justify-center rounded-xl bg-fp-ink text-sm font-semibold text-white"
        >
          Done
        </Link>
      </div>
    </div>
  )
}
