'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Check, Loader2 } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { untyped } from '@/lib/checkin/db'
import { useToast } from '@/components/ui/toast'
import type { ChallengePlayer, ChallengeStatus } from '@/lib/challenges'

const order: Record<ChallengeStatus, number> = { done_at_home: 0, not_done: 1, checked: 2 }

export function ChallengePlayers({
  challengeId,
  points,
  players,
  teams,
  teamId,
}: {
  challengeId: string
  points: number
  players: ChallengePlayer[]
  teams: { id: string; name: string }[]
  teamId: string | null
}) {
  const db = useMemo(() => untyped(createClient()), [])
  const router = useRouter()
  const toast = useToast()
  const [busy, setBusy] = useState<string | null>(null)

  async function set(p: ChallengePlayer, checked: boolean) {
    setBusy(p.player_id)
    const { error } = await db.rpc('check_challenge', { p_challenge_id: challengeId, p_player_id: p.player_id, p_checked: checked })
    setBusy(null)
    if (error) return toast.error(/not allowed/.test(error.message) ? "You can't check players on that team." : "Couldn't save. Try again.")
    if (checked) toast.success(`${p.first_name} gets ${points} points`)
    router.refresh()
  }

  const sorted = [...players].sort((a, b) => order[a.status] - order[b.status] || a.first_name.localeCompare(b.first_name))
  const doneCount = players.filter((p) => p.status === 'checked').length

  return (
    <div className="space-y-3">
      {teams.length > 0 && (
        <select
          value={teamId || ''}
          onChange={(e) => router.push(`/challenges/${challengeId}?team=${e.target.value}`)}
          className="h-11 w-full rounded-xl border border-[#DADADA] bg-white px-3 text-base text-fp-ink"
          aria-label="Team"
        >
          {teams.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
      )}
      <p className="px-1 text-sm text-fp-ink-2">
        {doneCount} of {players.length} done
      </p>
      {players.length === 0 ? (
        <p className="rounded-card bg-card px-4 py-4 text-sm text-fp-ink-2">No players on this team.</p>
      ) : (
        <ul className="rounded-card bg-card">
          {sorted.map((p) => (
            <li key={p.player_id} className="flex min-h-[64px] items-center gap-3 border-b border-[#EDEDED] px-4 py-2 last:border-b-0">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[15px] font-semibold text-fp-ink">
                  {p.first_name} {p.last_name}
                </span>
                <span className="block truncate text-[13px] text-fp-ink-2">
                  {p.status === 'checked' ? `Done · +${points}` : p.status === 'done_at_home' ? 'Says they can do it' : 'Not yet'}
                </span>
              </span>
              {p.can_check &&
                (p.status === 'checked' ? (
                  <button type="button" disabled={!!busy} onClick={() => set(p, false)} className="flex h-11 items-center gap-1.5 rounded-xl bg-status-present-bg px-3 text-sm font-bold text-status-present disabled:opacity-40">
                    {busy === p.player_id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />} Done
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={!!busy}
                    onClick={() => set(p, true)}
                    className={`flex h-11 items-center gap-1.5 rounded-xl px-4 text-sm font-bold disabled:opacity-40 ${p.status === 'done_at_home' ? 'bg-primary text-white' : 'border border-[#DADADA] bg-white text-fp-ink'}`}
                  >
                    {busy === p.player_id && <Loader2 className="h-4 w-4 animate-spin" />} Seen it
                  </button>
                ))}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
