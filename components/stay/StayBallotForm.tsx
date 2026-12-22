'use client'

import { useMemo, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { untyped } from '@/lib/checkin/db'
import { VOTE_AWARDS, type StayBallot } from '@/lib/stay'

/** A STAY captain's vote for best STAY buddy and best teammate (049). Can be changed while voting is open. */
export function StayBallotForm({ ballot }: { ballot: StayBallot }) {
  const db = useMemo(() => untyped(createClient()), [])
  const [votes, setVotes] = useState<Record<string, string>>({ ...(ballot.votes as Record<string, string>) })
  const [saved, setSaved] = useState<Record<string, string>>({ ...(ballot.votes as Record<string, string>) })
  const [busy, setBusy] = useState<string | null>(null)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)

  async function save(award: string) {
    setBusy(award)
    setMsg(null)
    const { error } = await db.rpc('cast_stay_vote', {
      p_window_id: ballot.window_id,
      p_award: award,
      p_voter_id: ballot.voter_id,
      p_nominee_id: votes[award],
    })
    setBusy(null)
    if (error) return setMsg({ ok: false, text: "Couldn't save your vote. Try again." })
    setSaved((s) => ({ ...s, [award]: votes[award] }))
    setMsg({ ok: true, text: 'Vote saved' })
  }

  return (
    <section className="space-y-4 rounded-card bg-card p-5">
      <div>
        <h2 className="text-[17px] font-bold text-fp-ink">Captain vote · {ballot.window_label}</h2>
        <p className="mt-1 text-sm text-fp-ink-2">As a captain, {ballot.voter_name} picks one player for each award. Votes are private.</p>
      </div>
      {VOTE_AWARDS.map((a) => (
        <div key={a.key} className="space-y-2">
          <p className="text-[15px] font-semibold text-fp-ink">{a.label}</p>
          <select
            value={votes[a.key] || ''}
            onChange={(e) => setVotes((v) => ({ ...v, [a.key]: e.target.value }))}
            className="h-12 w-full rounded-xl border border-[#DADADA] bg-white px-3 text-base text-fp-ink"
          >
            <option value="">Pick a player</option>
            {ballot.players.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} · {p.team}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => save(a.key)}
            disabled={!votes[a.key] || votes[a.key] === saved[a.key] || busy === a.key}
            className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-primary text-sm font-bold text-white disabled:opacity-50"
          >
            {busy === a.key && <Loader2 className="h-4 w-4 animate-spin" />}
            {saved[a.key] && votes[a.key] === saved[a.key] ? 'Voted' : 'Save vote'}
          </button>
        </div>
      ))}
      {msg && (
        <p className={`rounded-xl px-3 py-2 text-sm font-semibold ${msg.ok ? 'bg-status-present/10 text-status-present' : 'bg-status-absent-bg text-status-absent'}`}>{msg.text}</p>
      )}
    </section>
  )
}
