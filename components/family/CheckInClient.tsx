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

type Result = {
  result: 'ok' | 'duplicate' | 'bad_code' | 'not_allowed' | 'no_team' | 'outside_window' | 'rate_limited'
  team_name: string | null
  checkin_status: 'present' | 'late' | null
  checked_in_at: string | null
}

const messages: Record<Exclude<Result['result'], 'ok' | 'duplicate'>, string> = {
  bad_code: 'That code has changed. Scan the QR again.',
  not_allowed: "This player isn't linked to your login yet.",
  no_team: "This player isn't on a team yet. Ask your coach.",
  outside_window: "Today's session has finished, so check-in is closed. Your coach can still mark you.",
  rate_limited: 'Too many tries. Wait a few minutes, or ask your coach to tick you in.',
}

function name(p: FamilyPlayer) {
  return p.preferred_name || p.first_name
}

export function CheckInClient({ code, players }: { code: string; players: FamilyPlayer[] }) {
  const [results, setResults] = useState<Record<string, Result | 'loading'>>({})
  const autoRan = useRef(false)

  async function checkIn(playerId: string) {
    setResults((r) => ({ ...r, [playerId]: 'loading' }))
    const { data, error } = await untyped(createClient()).rpc('check_in', { p_code: code, p_player_id: playerId })
    const row = (Array.isArray(data) ? data[0] : data) as Result | undefined
    setResults((r) => ({
      ...r,
      [playerId]: error || !row ? { result: 'bad_code', team_name: null, checkin_status: null, checked_in_at: null } : row,
    }))
  }

  // One child on the login: check in straight away.
  useEffect(() => {
    if (players.length === 1 && !autoRan.current) {
      autoRan.current = true
      checkIn(players[0].player_id)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-4xl text-fp-ink">{players.length === 1 ? 'Checking in' : "Who's here?"}</h1>
        {players.length > 1 && <p className="mt-1 text-[15px] text-fp-ink-2">Tap each player who&apos;s at training.</p>}
      </div>

      <ul className="space-y-3">
        {players.map((p) => {
          const r = results[p.player_id]
          const ok = r && r !== 'loading' && (r.result === 'ok' || r.result === 'duplicate')
          return (
            <li key={p.player_id} className="rounded-card bg-card p-4">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate text-lg font-bold text-fp-ink">
                    {name(p)} {p.last_name}
                  </p>
                  <p className="truncate text-sm text-fp-ink-2">
                    {ok && r.team_name ? r.team_name : p.team_names.join(' · ')}
                  </p>
                </div>
                {ok ? (
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-status-present text-white">
                    <Check className="h-6 w-6" />
                  </span>
                ) : (
                  <Button onClick={() => checkIn(p.player_id)} disabled={r === 'loading'} className="shrink-0">
                    {r === 'loading' ? 'Checking…' : r ? 'Try again' : 'Check in'}
                  </Button>
                )}
              </div>
              {ok && (
                <div className="mt-3 flex items-center gap-2 text-sm text-fp-ink-2">
                  <StatusChip status={r.checkin_status || 'present'} />
                  <span>
                    {r.result === 'duplicate' ? 'Already checked in' : "You're in"}
                    {r.checked_in_at ? ` at ${formatTime(r.checked_in_at)}` : ''}
                  </span>
                </div>
              )}
              {r && r !== 'loading' && !ok && (
                <p className="mt-3 rounded-xl bg-status-absent-bg px-3 py-2 text-sm font-semibold text-status-absent">
                  {messages[r.result as keyof typeof messages]}
                </p>
              )}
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
