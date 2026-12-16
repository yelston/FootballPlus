'use client'

import { useFormStatus } from 'react-dom'
import { startSession } from '@/app/(protected)/coach/actions'
import { Button } from '@/components/ui/button'

function nowRounded(offsetMinutes = 0) {
  const d = new Date(Date.now() + offsetMinutes * 60_000)
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Singapore',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(d)
  const h = parts.find((p) => p.type === 'hour')?.value ?? '16'
  const m = Number(parts.find((p) => p.type === 'minute')?.value ?? '0')
  return `${h}:${String(Math.floor(m / 15) * 15).padStart(2, '0')}`
}

function Submit() {
  const { pending } = useFormStatus()
  return (
    <Button type="submit" size="lg" className="mt-4 w-full" disabled={pending}>
      {pending ? 'Starting…' : 'Start session and show QR'}
    </Button>
  )
}

const field =
  'mt-1.5 h-12 w-full rounded-xl border-2 border-input bg-card px-3 text-base text-fp-ink focus:border-fp-ink focus:outline-none'

export function StartSessionForm({ teams }: { teams: { id: string; name: string }[] }) {
  return (
    <form action={startSession} className="mt-4 space-y-3">
      <label className="block text-sm font-semibold text-fp-ink">
        Team
        <select name="teamId" required className={field} defaultValue={teams.length === 1 ? teams[0].id : ''}>
          {teams.length > 1 && <option value="">Choose a team</option>}
          {teams.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
      </label>
      <label className="block text-sm font-semibold text-fp-ink">
        Type
        <select name="type" className={field} defaultValue="training">
          <option value="training">Training</option>
          <option value="match_day">Match day</option>
          <option value="study">Study</option>
          <option value="stay_session">STAY session</option>
        </select>
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className="block text-sm font-semibold text-fp-ink">
          Starts
          <input name="start" type="time" required defaultValue={nowRounded()} className={field} />
        </label>
        <label className="block text-sm font-semibold text-fp-ink">
          Ends
          <input name="end" type="time" required defaultValue={nowRounded(120)} className={field} />
        </label>
      </div>
      <label className="block text-sm font-semibold text-fp-ink">
        Venue <span className="font-normal text-fp-ink-3">(optional)</span>
        <input name="location" type="text" placeholder="e.g. Kwong Wah field" className={field} />
      </label>
      <Submit />
    </form>
  )
}
