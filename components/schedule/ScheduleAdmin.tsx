'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2, MapPin, Plus, Trash2, Trophy } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { untyped } from '@/lib/checkin/db'
import { useToast } from '@/components/ui/toast'
import { WEEKDAYS, dayLabel, itemTitle, timeRange, type ScheduleSlot, type TeamItem } from '@/lib/schedule'

const field = 'h-11 w-full rounded-xl border border-[#DADADA] bg-white px-3 text-base text-fp-ink'
type EventDraft = { kind: 'match' | 'training' | 'other'; date: string; starts: string; ends: string; opponent: string; title: string; location: string; notes: string }

export function ScheduleAdmin({
  teams,
  team,
  slots,
  items,
  canEdit,
  today,
}: {
  teams: { id: string; name: string }[]
  team: { id: string; name: string }
  slots: ScheduleSlot[]
  items: TeamItem[]
  canEdit: boolean
  today: string
}) {
  const db = useMemo(() => untyped(createClient()), [])
  const router = useRouter()
  const toast = useToast()
  const [busy, setBusy] = useState<string | null>(null)
  const [addingSlot, setAddingSlot] = useState(false)
  const [slot, setSlot] = useState({ weekday: '6', starts: '16:00', ends: '18:00', location: '' })
  const [addingEvent, setAddingEvent] = useState(false)
  const [ev, setEv] = useState<EventDraft>({ kind: 'match', date: today, starts: '09:00', ends: '11:00', opponent: '', title: '', location: '', notes: '' })

  async function call(key: string, fn: string, args: Record<string, unknown>, ok: string) {
    setBusy(key)
    const { error } = await db.rpc(fn, args)
    setBusy(null)
    if (error) {
      toast.error(/not allowed/.test(error.message) ? "You can't change this team's schedule." : /check constraint/.test(error.message) ? 'Check the times: the end must be after the start.' : "Couldn't save. Try again.")
      return false
    }
    toast.success(ok)
    router.refresh()
    return true
  }

  return (
    <div className="space-y-4">
      <select value={team.id} onChange={(e) => router.push(`/schedule?team=${e.target.value}`)} className={field} aria-label="Team">
        {teams.map((t) => (
          <option key={t.id} value={t.id}>
            {t.name}
          </option>
        ))}
      </select>

      <section className="space-y-2">
        <h2 className="px-1 text-xs font-semibold uppercase tracking-wide text-fp-ink-3">Every week</h2>
        <ul className="rounded-card bg-card">
          {slots.length === 0 && <li className="px-4 py-4 text-sm text-fp-ink-2">No weekly training set.</li>}
          {slots.map((s) => (
            <li key={s.id} className="flex min-h-[56px] items-center gap-3 border-b border-[#EDEDED] px-4 py-2 last:border-b-0">
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-semibold text-fp-ink">
                  {WEEKDAYS[s.weekday]} · {timeRange(s.starts_at, s.ends_at)}
                </span>
                {s.location && <span className="block text-[13px] text-fp-ink-2">{s.location}</span>}
              </span>
              {canEdit && (
                <button type="button" aria-label="Remove" disabled={!!busy} onClick={() => call(s.id, 'remove_schedule_slot', { p_slot_id: s.id }, 'Removed')} className="flex h-10 w-10 items-center justify-center rounded-lg text-fp-ink-2 disabled:opacity-40">
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </li>
          ))}
        </ul>
        {canEdit &&
          (addingSlot ? (
            <div className="space-y-3 rounded-card bg-card p-4">
              <div className="grid grid-cols-3 gap-2">
                <select value={slot.weekday} onChange={(e) => setSlot({ ...slot, weekday: e.target.value })} className={field} aria-label="Day">
                  {WEEKDAYS.map((d, i) => (
                    <option key={d} value={i}>
                      {d}
                    </option>
                  ))}
                </select>
                <input type="time" value={slot.starts} onChange={(e) => setSlot({ ...slot, starts: e.target.value })} className={field} aria-label="Starts" />
                <input type="time" value={slot.ends} onChange={(e) => setSlot({ ...slot, ends: e.target.value })} className={field} aria-label="Ends" />
              </div>
              <input value={slot.location} maxLength={120} onChange={(e) => setSlot({ ...slot, location: e.target.value })} placeholder="Where (optional)" className={field} />
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={busy === 'slot'}
                  onClick={async () => {
                    if (await call('slot', 'save_schedule_slot', { p_team_id: team.id, p_weekday: Number(slot.weekday), p_starts_at: slot.starts, p_ends_at: slot.ends, p_location: slot.location }, 'Added')) setAddingSlot(false)
                  }}
                  className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-primary text-sm font-bold text-white disabled:opacity-40"
                >
                  {busy === 'slot' && <Loader2 className="h-4 w-4 animate-spin" />} Add weekly training
                </button>
                <button type="button" onClick={() => setAddingSlot(false)} className="h-11 rounded-xl border border-[#DADADA] bg-white px-4 text-sm font-semibold text-fp-ink">
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <button type="button" onClick={() => setAddingSlot(true)} className="flex h-11 w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-[#C9C9C9] text-sm font-bold text-fp-ink">
              <Plus className="h-4 w-4" /> Weekly training
            </button>
          ))}
      </section>

      <section className="space-y-2">
        <h2 className="px-1 text-xs font-semibold uppercase tracking-wide text-fp-ink-3">Next 6 weeks</h2>
        {canEdit &&
          (addingEvent ? (
            <div className="space-y-3 rounded-card bg-card p-4">
              <div className="flex gap-1 rounded-xl bg-[#EDEDEB] p-1">
                {(['match', 'training', 'other'] as const).map((k) => (
                  <button key={k} type="button" onClick={() => setEv({ ...ev, kind: k })} className={`h-9 flex-1 rounded-lg text-sm font-bold ${ev.kind === k ? 'bg-white text-fp-ink shadow-sm' : 'text-fp-ink-2'}`}>
                    {k === 'match' ? 'Match' : k === 'training' ? 'Extra training' : 'Other'}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-3 gap-2">
                <input type="date" value={ev.date} min={today} onChange={(e) => setEv({ ...ev, date: e.target.value })} className={field} aria-label="Date" />
                <input type="time" value={ev.starts} onChange={(e) => setEv({ ...ev, starts: e.target.value })} className={field} aria-label="Starts" />
                <input type="time" value={ev.ends} onChange={(e) => setEv({ ...ev, ends: e.target.value })} className={field} aria-label="Ends" />
              </div>
              {ev.kind === 'match' ? (
                <input value={ev.opponent} maxLength={100} onChange={(e) => setEv({ ...ev, opponent: e.target.value })} placeholder="Against (optional)" className={field} />
              ) : (
                <input value={ev.title} maxLength={100} onChange={(e) => setEv({ ...ev, title: e.target.value })} placeholder="What is it? (optional)" className={field} />
              )}
              <input value={ev.location} maxLength={120} onChange={(e) => setEv({ ...ev, location: e.target.value })} placeholder="Where (optional)" className={field} />
              <input value={ev.notes} maxLength={300} onChange={(e) => setEv({ ...ev, notes: e.target.value })} placeholder="Note for families, e.g. bring white kit (optional)" className={field} />
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={busy === 'event' || !ev.date}
                  onClick={async () => {
                    if (
                      await call(
                        'event',
                        'save_team_event',
                        { p_team_id: team.id, p_kind: ev.kind, p_event_date: ev.date, p_starts_at: ev.starts || null, p_ends_at: ev.ends || null, p_title: ev.title, p_opponent: ev.opponent, p_location: ev.location, p_notes: ev.notes },
                        'Added'
                      )
                    )
                      setAddingEvent(false)
                  }}
                  className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-primary text-sm font-bold text-white disabled:opacity-40"
                >
                  {busy === 'event' && <Loader2 className="h-4 w-4 animate-spin" />} Add
                </button>
                <button type="button" onClick={() => setAddingEvent(false)} className="h-11 rounded-xl border border-[#DADADA] bg-white px-4 text-sm font-semibold text-fp-ink">
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <button type="button" onClick={() => setAddingEvent(true)} className="flex h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-primary text-sm font-bold text-white">
              <Plus className="h-4 w-4" /> Match or other date
            </button>
          ))}
        <ul className="rounded-card bg-card">
          {items.length === 0 && <li className="px-4 py-4 text-sm text-fp-ink-2">Nothing in the next 6 weeks.</li>}
          {items.map((i) => {
            const key = `${i.item_date}:${i.kind}:${i.starts_at}:${i.event_id}`
            return (
              <li key={key} className="flex min-h-[56px] items-center gap-3 border-b border-[#EDEDED] px-4 py-2 last:border-b-0">
                {i.kind === 'match' && <Trophy className="h-4 w-4 shrink-0 text-primary" />}
                <span className={`min-w-0 flex-1 ${i.cancelled ? 'opacity-60' : ''}`}>
                  <span className={`block text-[15px] font-semibold text-fp-ink ${i.cancelled ? 'line-through' : ''}`}>
                    {dayLabel(i.item_date, today)} · {itemTitle(i)}
                  </span>
                  <span className="flex items-center gap-1 text-[13px] text-fp-ink-2">
                    {i.cancelled ? 'Cancelled' : timeRange(i.starts_at, i.ends_at)}
                    {i.location && !i.cancelled && (
                      <>
                        {' · '}
                        <MapPin className="h-3 w-3" /> {i.location}
                      </>
                    )}
                  </span>
                </span>
                {canEdit && i.event_id && i.cancelled && (
                  <button type="button" disabled={!!busy} onClick={() => call(key, 'delete_team_event', { p_event_id: i.event_id }, 'Training is back on')} className="h-10 rounded-lg px-2 text-sm font-semibold text-primary underline underline-offset-2 disabled:opacity-40">
                    Bring back
                  </button>
                )}
                {canEdit && i.event_id && !i.cancelled && (
                  <button type="button" aria-label="Delete" disabled={!!busy} onClick={() => call(key, 'delete_team_event', { p_event_id: i.event_id }, 'Deleted')} className="flex h-10 w-10 items-center justify-center rounded-lg text-fp-ink-2 disabled:opacity-40">
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
                {canEdit && !i.event_id && !i.cancelled && (
                  <button
                    type="button"
                    disabled={!!busy}
                    onClick={() => call(key, 'save_team_event', { p_team_id: team.id, p_kind: 'cancelled', p_event_date: i.item_date }, 'Training cancelled for that day')}
                    className="h-10 rounded-lg px-2 text-sm font-semibold text-fp-ink-2 underline underline-offset-2 disabled:opacity-40"
                  >
                    Cancel day
                  </button>
                )}
              </li>
            )
          })}
        </ul>
      </section>
    </div>
  )
}
