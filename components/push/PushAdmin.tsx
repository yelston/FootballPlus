'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2 } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { untyped } from '@/lib/checkin/db'
import { useToast } from '@/components/ui/toast'

export type PushOverview = {
  family_logins: number
  staff_logins: number
  phones: number
  sent_7_days: number
  waiting: number
  last_error: string | null
  push_send_url: string | null
  training_reminder_hours: number
  match_reminder_hour: number
}

function hourLabel(h: number) {
  return `${h % 12 === 0 ? 12 : h % 12}${h < 12 ? 'am' : 'pm'}`
}

/** Admin: who has reminders on (counts only) and when reminders go out. */
export function PushAdmin({ overview, suggestedUrl }: { overview: PushOverview; suggestedUrl: string }) {
  const db = useMemo(() => untyped(createClient()), [])
  const router = useRouter()
  const toast = useToast()
  const [url, setUrl] = useState(overview.push_send_url || '')
  const [hours, setHours] = useState(overview.training_reminder_hours)
  const [matchHour, setMatchHour] = useState(overview.match_reminder_hour)
  const [busy, setBusy] = useState(false)

  async function save() {
    setBusy(true)
    const { error } = await db.rpc('set_push_settings', { p_send_url: url, p_training_hours: hours, p_match_hour: matchHour })
    setBusy(false)
    if (error) return toast.error(error.message.includes('violates') ? 'The address must start with https://' : "Couldn't save. Try again.")
    toast.success('Saved.')
    router.refresh()
  }

  const stats = [
    { label: 'Family logins', value: overview.family_logins },
    { label: 'Staff logins', value: overview.staff_logins },
    { label: 'Phones', value: overview.phones },
    { label: 'Sent this week', value: overview.sent_7_days },
  ]

  return (
    <section className="space-y-3">
      <h2 className="px-1 text-xs font-semibold uppercase tracking-wide text-fp-ink-3">For admins</h2>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {stats.map((s) => (
          <div key={s.label} className="rounded-card bg-card p-4">
            <p className="font-display text-3xl text-fp-ink">{s.value}</p>
            <p className="text-sm text-fp-ink-2">{s.label}</p>
          </div>
        ))}
      </div>
      {!overview.push_send_url && (
        <p className="rounded-card bg-[#FFF4D6] p-4 text-sm text-fp-ink">
          Reminders are queued but not sent until the send address is filled in below.
        </p>
      )}
      {overview.waiting > 0 && overview.push_send_url && (
        <p className="rounded-card bg-[#FFF4D6] p-4 text-sm text-fp-ink">
          {overview.waiting} waiting to send.{overview.last_error ? ` Last problem: ${overview.last_error}` : ''}
        </p>
      )}
      <div className="space-y-4 rounded-card bg-card p-4">
        <label className="block">
          <span className="block text-sm font-semibold text-fp-ink">Send address</span>
          <span className="block text-sm text-fp-ink-2">The app address the database calls to send. Use the live address once the app moves to main.</span>
          <input
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder={suggestedUrl}
            inputMode="url"
            className="mt-2 h-11 w-full rounded-xl border border-fp-line bg-white px-3 text-[15px]"
          />
          {!url && (
            <button type="button" onClick={() => setUrl(suggestedUrl)} className="mt-1 text-sm font-semibold text-primary">
              Use this app&apos;s address
            </button>
          )}
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className="block text-sm font-semibold text-fp-ink">Training reminder</span>
            <select value={hours} onChange={(e) => setHours(Number(e.target.value))} className="mt-2 h-11 w-full rounded-xl border border-fp-line bg-white px-3 text-[15px]">
              {Array.from({ length: 12 }, (_, i) => i + 1).map((h) => (
                <option key={h} value={h}>
                  {h} {h === 1 ? 'hour' : 'hours'} before
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="block text-sm font-semibold text-fp-ink">Match reminder, day before</span>
            <select value={matchHour} onChange={(e) => setMatchHour(Number(e.target.value))} className="mt-2 h-11 w-full rounded-xl border border-fp-line bg-white px-3 text-[15px]">
              {Array.from({ length: 17 }, (_, i) => i + 6).map((h) => (
                <option key={h} value={h}>
                  From {hourLabel(h)}
                </option>
              ))}
            </select>
          </label>
        </div>
        <button
          type="button"
          onClick={save}
          disabled={busy}
          className="flex h-11 w-full items-center justify-center rounded-full bg-fp-ink text-sm font-semibold text-white disabled:opacity-60"
        >
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Save'}
        </button>
      </div>
    </section>
  )
}
