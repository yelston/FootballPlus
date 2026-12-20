'use client'

import { useMemo, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { untyped } from '@/lib/checkin/db'
import { FACES, FEELING_WORDS as WORDS } from '@/lib/wellbeing'


/**
 * Wellbeing check (041), shown on "You're in". One row per child just checked in.
 * A 1 or 2 quietly opens a follow-up for their mentor or coach.
 */
export function WellbeingAsk({ players }: { players: { playerId: string; sessionId: string; name: string }[] }) {
  const db = useMemo(() => untyped(createClient()), [])
  const [picked, setPicked] = useState<Record<string, number>>({})
  const [failed, setFailed] = useState<string | null>(null)

  async function pick(p: { playerId: string; sessionId: string }, score: number) {
    setFailed(null)
    setPicked((x) => ({ ...x, [p.playerId]: score }))
    const { error } = await db.rpc('record_wellbeing', { p_session_id: p.sessionId, p_player_id: p.playerId, p_score: score })
    if (error) {
      setPicked((x) => {
        const next = { ...x }
        delete next[p.playerId]
        return next
      })
      setFailed("Couldn't save that. Tap again.")
    }
  }

  if (players.length === 0) return null
  return (
    <div className="w-full max-w-xs space-y-3 rounded-2xl bg-white/95 p-4 text-left text-fp-ink">
      <p className="text-center text-[15px] font-bold">How are you feeling today?</p>
      {players.map((p) => {
        const score = picked[p.playerId]
        return (
          <div key={p.playerId} className="space-y-1.5">
            {players.length > 1 && <p className="text-[13px] font-semibold text-fp-ink-2">{p.name}</p>}
            <div className="grid grid-cols-5 gap-1.5" role="group" aria-label={`How ${p.name} feels`}>
              {FACES.map((face, i) => (
                <button
                  key={face}
                  type="button"
                  aria-label={WORDS[i]}
                  aria-pressed={score === i + 1}
                  onClick={() => pick(p, i + 1)}
                  className={`flex h-12 items-center justify-center rounded-xl text-2xl ${score === i + 1 ? 'bg-fp-ink ring-2 ring-fp-ink' : 'bg-[#F1F1EF]'}`}
                >
                  {face}
                </button>
              ))}
            </div>
            {score !== undefined && (
              <p className="text-center text-[13px] font-semibold text-fp-ink-2">
                {score <= 2 ? "Thanks for telling us. Your coach will check in with you." : `${WORDS[score - 1]}. Thanks!`}
              </p>
            )}
          </div>
        )
      })}
      {failed && <p className="text-center text-[13px] font-semibold text-status-absent">{failed}</p>}
    </div>
  )
}
