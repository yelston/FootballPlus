'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Check, ChevronRight, Loader2 } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { untyped } from '@/lib/checkin/db'
import type { FollowUp } from '@/lib/checkin/followUps'
import { useToast } from '@/components/ui/toast'

function shortDate(date: string) {
  return new Intl.DateTimeFormat('en-SG', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(
    new Date(`${date}T00:00:00Z`)
  )
}

/**
 * Players who missed 2 sessions in a row (028) or said they feel low at check-in (041).
 * The mentor (or main coach until a mentor is set) follows up, then marks it done with a short note.
 */
export function FollowUps({ items }: { items: FollowUp[] }) {
  const db = useMemo(() => untyped(createClient()), [])
  const router = useRouter()
  const toast = useToast()
  const [open, setOpen] = useState<string | null>(null)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<Set<string>>(new Set())

  const left = items.filter((f) => !done.has(f.id))
  if (left.length === 0) return null

  async function close(f: FollowUp) {
    setBusy(true)
    const { error } = await db.rpc('close_player_alert', { p_alert_id: f.id, p_note: note })
    setBusy(false)
    if (error) return toast.error("Couldn't save. Try again.")
    setDone((d) => new Set(d).add(f.id))
    setOpen(null)
    setNote('')
    toast.success(`${f.playerName} done`)
    router.refresh()
  }

  return (
    <section aria-label="Follow-ups" className="space-y-2">
      <h2 className="text-xs font-bold uppercase tracking-wide text-fp-ink-3">Follow-ups · {left.length}</h2>
      <ul className="rounded-[18px] bg-card">
        {left.map((f) => (
          <li key={f.id} className="border-b border-[#EDEDED] last:border-b-0">
            <div className="flex min-h-[60px] items-center gap-2 pl-4 pr-2">
              <Link href={`/players/${f.playerId}`} className="flex min-w-0 flex-1 items-center gap-2 py-2">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-base font-bold text-fp-ink">{f.playerName}</span>
                  <span className="block text-[13px] text-fp-ink-2">
                    {f.kind === 'wemwbs' ? (
                      <>
                        Check in quietly after their wellbeing check · {f.teamName}
                      </>
                    ) : f.kind === 'low_wellbeing' ? (
                      <>
                        Feeling low ({f.score} of 5) · {f.teamName} · {shortDate(new Date(f.createdAt).toLocaleDateString('en-CA', { timeZone: 'Asia/Singapore' }))}
                      </>
                    ) : (
                      <>
                        Missed {f.missedCount} in a row · {f.teamName}
                        {f.lastDate ? ` · last ${shortDate(f.lastDate)}` : ''}
                      </>
                    )}
                  </span>
                </span>
                <ChevronRight className="h-[18px] w-[18px] shrink-0 text-fp-ink-3" />
              </Link>
              {open !== f.id && (
                <button
                  type="button"
                  onClick={() => {
                    setOpen(f.id)
                    setNote('')
                  }}
                  className="flex h-11 shrink-0 items-center gap-1.5 rounded-xl border border-[#DADADA] px-3 text-sm font-bold text-fp-ink hover:bg-[#F4F4F2]"
                >
                  <Check className="h-4 w-4" /> Done
                </button>
              )}
            </div>
            {open === f.id && (
              <form
                className="space-y-2 px-4 pb-3"
                onSubmit={(e) => {
                  e.preventDefault()
                  close(f)
                }}
              >
                <label className="block text-[13px] font-semibold text-fp-ink-2" htmlFor={`note-${f.id}`}>
                  What happened? (optional)
                </label>
                <input
                  id={`note-${f.id}`}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="e.g. Called mum, exams this week"
                  maxLength={300}
                  autoFocus
                  className="h-11 w-full rounded-xl border border-[#DADADA] bg-white px-3 text-base text-fp-ink outline-none focus:border-fp-ink"
                />
                <div className="flex gap-2">
                  <button
                    type="submit"
                    disabled={busy}
                    className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-primary text-sm font-bold text-white hover:bg-fp-red-dark disabled:opacity-60"
                  >
                    {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                    Mark done
                  </button>
                  <button
                    type="button"
                    onClick={() => setOpen(null)}
                    className="h-11 rounded-xl px-4 text-sm font-semibold text-fp-ink-2"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}
          </li>
        ))}
      </ul>
      <p className="px-1 text-xs text-fp-ink-3">Have a quiet word with the player or their family, then mark it done.</p>
    </section>
  )
}
