'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { CheckCircle2, Loader2, PlayCircle, Star, Target } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { untyped } from '@/lib/checkin/db'
import { useToast } from '@/components/ui/toast'
import { shortDate } from '@/lib/points'
import type { FamilyChallenge } from '@/lib/challenges'

export function FamilyChallenges({ playerId, name, challenges }: { playerId: string; name: string; challenges: FamilyChallenge[] }) {
  const db = useMemo(() => untyped(createClient()), [])
  const router = useRouter()
  const toast = useToast()
  const [busy, setBusy] = useState<string | null>(null)

  async function mark(c: FamilyChallenge, done: boolean) {
    setBusy(c.id)
    const { error } = await db.rpc('mark_challenge_done', { p_challenge_id: c.id, p_player_id: playerId, p_done: done })
    setBusy(null)
    if (error) {
      return toast.error(/already checked/.test(error.message) ? 'Your coach has already checked this one.' : /isn't open/.test(error.message) ? 'This challenge has closed.' : "Couldn't save. Try again.")
    }
    if (done) toast.success(`Nice! Show your coach at training.`)
    router.refresh()
  }

  const open = challenges.filter((c) => c.status !== 'checked')
  const done = challenges.filter((c) => c.status === 'checked')

  if (challenges.length === 0) {
    return <p className="rounded-card bg-card px-4 py-4 text-sm text-fp-ink-2">No challenges for {name} right now. Your coach will add new ones.</p>
  }

  return (
    <div className="space-y-3">
      {open.map((c) => (
        <article key={c.id} className="space-y-3 rounded-card bg-card p-4">
          <div className="flex items-start gap-3">
            <Target className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
            <div className="min-w-0 flex-1">
              <p className="text-[17px] font-bold text-fp-ink">{c.title}</p>
              {c.how_to && <p className="whitespace-pre-line text-[15px] text-fp-ink-2">{c.how_to}</p>}
              <p className="mt-1 text-[13px] text-fp-ink-3">
                {c.team_name || 'Whole club'}
                {c.ends_on && ` · until ${shortDate(c.ends_on)}`}
              </p>
            </div>
            <span className="flex shrink-0 items-center gap-1 font-display text-2xl text-fp-ink">
              <Star className="h-4 w-4 fill-[#FFC93C] text-[#FFC93C]" />
              {c.points}
            </span>
          </div>
          {c.demo_url && (
            <a href={c.demo_url} target="_blank" rel="noopener noreferrer" className="flex h-11 items-center justify-center gap-1.5 rounded-xl border border-[#DADADA] text-sm font-semibold text-fp-ink">
              <PlayCircle className="h-4 w-4" /> Watch how
            </a>
          )}
          {c.status === 'not_done' ? (
            <button
              type="button"
              disabled={busy === c.id}
              onClick={() => mark(c, true)}
              className="flex h-12 w-full items-center justify-center gap-1.5 rounded-xl bg-primary text-base font-bold text-white disabled:opacity-40"
            >
              {busy === c.id && <Loader2 className="h-4 w-4 animate-spin" />} I can do it!
            </button>
          ) : (
            <div className="flex items-center gap-3 rounded-xl bg-status-late-bg px-3 py-2">
              <p className="flex-1 text-[14px] font-semibold text-fp-ink">Show your coach at the next training</p>
              <button type="button" disabled={busy === c.id} onClick={() => mark(c, false)} className="text-sm font-semibold text-fp-ink-2 underline underline-offset-2 disabled:opacity-40">
                Undo
              </button>
            </div>
          )}
        </article>
      ))}
      {done.length > 0 && (
        <section className="space-y-2">
          <h2 className="px-1 text-xs font-semibold uppercase tracking-wide text-fp-ink-3">Done</h2>
          <ul className="rounded-card bg-card">
            {done.map((c) => (
              <li key={c.id} className="flex min-h-[56px] items-center gap-3 border-b border-[#EDEDED] px-4 py-2 last:border-b-0">
                <CheckCircle2 className="h-5 w-5 shrink-0 text-status-present" />
                <span className="min-w-0 flex-1 truncate text-[15px] font-semibold text-fp-ink">{c.title}</span>
                <span className="font-display text-xl text-fp-ink">+{c.points}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
