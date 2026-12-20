'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2, MapPin, Trophy } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { untyped } from '@/lib/checkin/db'
import { useToast } from '@/components/ui/toast'
import { dayLabel, itemTitle, reasonLabel, timeRange, type AbsenceReason, type FamilyItem } from '@/lib/schedule'

const REASONS: AbsenceReason[] = ['sick', 'exams', 'no_transport', 'other']

export function FamilySchedule({ items, today }: { items: FamilyItem[]; today: string }) {
  const db = useMemo(() => untyped(createClient()), [])
  const router = useRouter()
  const toast = useToast()
  const [open, setOpen] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const kids = new Set(items.map((i) => i.player_id)).size

  async function send(i: FamilyItem, reason: AbsenceReason) {
    const key = `${i.player_id}:${i.team_id}:${i.item_date}`
    setBusy(key)
    const { error } = await db.rpc('report_absence', { p_player_id: i.player_id, p_team_id: i.team_id, p_date: i.item_date, p_reason: reason })
    setBusy(null)
    setOpen(null)
    if (error) return toast.error("Couldn't send. Try again.")
    toast.success(`Thanks. The coach will see ${i.preferred_name || i.first_name} can't come.`)
    router.refresh()
  }

  async function undo(i: FamilyItem) {
    const key = `${i.player_id}:${i.team_id}:${i.item_date}`
    setBusy(key)
    const { error } = await db.rpc('cancel_absence', { p_player_id: i.player_id, p_team_id: i.team_id, p_date: i.item_date })
    setBusy(null)
    if (error) return toast.error("Couldn't change it. Try again.")
    router.refresh()
  }

  if (items.length === 0) {
    return <p className="rounded-card bg-card px-4 py-4 text-sm text-fp-ink-2">Nothing on the calendar yet. Your coach will add training times and matches.</p>
  }

  const days = Array.from(new Set(items.map((i) => i.item_date)))
  return (
    <div className="space-y-4">
      {days.map((d) => (
        <section key={d} className="space-y-2">
          <h2 className="px-1 text-xs font-semibold uppercase tracking-wide text-fp-ink-3">{dayLabel(d, today)}</h2>
          <ul className="space-y-2">
            {items
              .filter((i) => i.item_date === d)
              .map((i) => {
                const key = `${i.player_id}:${i.team_id}:${i.item_date}`
                const name = i.preferred_name || i.first_name
                return (
                  <li key={`${key}:${i.kind}:${i.starts_at}`} className={`rounded-card p-4 ${i.kind === 'match' ? 'bg-fp-ink text-white' : 'bg-card text-fp-ink'} ${i.cancelled ? 'opacity-60' : ''}`}>
                    <div className="flex items-start gap-3">
                      {i.kind === 'match' && <Trophy className="mt-0.5 h-5 w-5 shrink-0 text-[#FFC93C]" />}
                      <div className="min-w-0 flex-1">
                        <p className="text-[16px] font-bold">
                          <span className={i.cancelled ? 'line-through' : ''}>{itemTitle(i)}</span>
                          {i.cancelled && <span className="ml-2 text-[13px] font-semibold">No training</span>}
                        </p>
                        <p className={`text-[14px] ${i.kind === 'match' ? 'text-white/80' : 'text-fp-ink-2'}`}>
                          {[kids > 1 ? name : null, i.team_name, timeRange(i.starts_at, i.ends_at)].filter(Boolean).join(' · ')}
                        </p>
                        {i.location && (
                          <p className={`mt-0.5 flex items-center gap-1 text-[13px] ${i.kind === 'match' ? 'text-white/70' : 'text-fp-ink-3'}`}>
                            <MapPin className="h-3.5 w-3.5" /> {i.location}
                          </p>
                        )}
                        {i.notes && <p className={`mt-1 text-[13px] ${i.kind === 'match' ? 'text-white/80' : 'text-fp-ink-2'}`}>{i.notes}</p>}
                      </div>
                    </div>
                    {!i.cancelled &&
                      (i.absence_reason ? (
                        <div className={`mt-3 flex items-center gap-3 rounded-xl px-3 py-2 ${i.kind === 'match' ? 'bg-white/15' : 'bg-status-excused-bg'}`}>
                          <p className="flex-1 text-[14px] font-semibold">
                            {name} can&apos;t come · {reasonLabel[i.absence_reason]}
                          </p>
                          <button type="button" disabled={busy === key} onClick={() => undo(i)} className="text-sm font-semibold underline underline-offset-2 disabled:opacity-40">
                            Undo
                          </button>
                        </div>
                      ) : open === key ? (
                        <div className="mt-3 space-y-2">
                          <p className="text-[13px] font-semibold">Why can&apos;t {name} come?</p>
                          <div className="grid grid-cols-2 gap-2">
                            {REASONS.map((r) => (
                              <button
                                key={r}
                                type="button"
                                disabled={busy === key}
                                onClick={() => send(i, r)}
                                className={`flex h-11 items-center justify-center gap-1.5 rounded-xl text-sm font-bold disabled:opacity-40 ${i.kind === 'match' ? 'bg-white text-fp-ink' : 'border border-[#DADADA] bg-white text-fp-ink'}`}
                              >
                                {busy === key && <Loader2 className="h-4 w-4 animate-spin" />}
                                {reasonLabel[r]}
                              </button>
                            ))}
                          </div>
                          <button type="button" onClick={() => setOpen(null)} className="text-[13px] font-semibold underline underline-offset-2">
                            Never mind
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setOpen(key)}
                          className={`mt-3 h-10 rounded-xl px-4 text-sm font-semibold ${i.kind === 'match' ? 'bg-white/15 text-white' : 'border border-[#DADADA] bg-white text-fp-ink'}`}
                        >
                          {kids > 1 ? `${name} can't come` : "Can't come"}
                        </button>
                      ))}
                  </li>
                )
              })}
          </ul>
        </section>
      ))}
    </div>
  )
}
