'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Check, ChevronRight, Loader2 } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { untyped } from '@/lib/checkin/db'
import type { SessionToConfirm } from '@/lib/checkin/toConfirm'
import { useToast } from '@/components/ui/toast'

function dayLabel(date: string, today: string) {
  const d = new Date(`${date}T00:00:00Z`)
  const diff = Math.round((Date.parse(`${today}T00:00:00Z`) - d.getTime()) / 86_400_000)
  if (diff === 0) return 'Today'
  if (diff === 1) return 'Yesterday'
  return new Intl.DateTimeFormat('en-SG', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(d)
}

/** Ended sessions waiting for the coach's one-tap confirm (brief: within 24 hours). */
export function ConfirmList({ sessions, today }: { sessions: SessionToConfirm[]; today: string }) {
  const db = useMemo(() => untyped(createClient()), [])
  const router = useRouter()
  const toast = useToast()
  const [busy, setBusy] = useState<string | null>(null)
  const [done, setDone] = useState<Set<string>>(new Set())

  const left = sessions.filter((s) => !done.has(s.id))
  if (left.length === 0) return null

  async function confirm(s: SessionToConfirm) {
    setBusy(s.id)
    const { error } = await db.rpc('confirm_session', { p_session_id: s.id })
    setBusy(null)
    if (error) return toast.error("Couldn't confirm. Try again.")
    setDone((d) => new Set(d).add(s.id))
    toast.success(`${s.teamName} confirmed`)
    router.refresh()
  }

  return (
    <section aria-label="Sessions to confirm" className="space-y-2">
      <h2 className="text-xs font-bold uppercase tracking-wide text-fp-ink-3">To confirm · {left.length}</h2>
      <ul className="rounded-[18px] bg-card">
        {left.map((s) => (
          <li key={s.id} className="flex min-h-[60px] items-center gap-2 border-b border-[#EDEDED] pl-4 pr-2 last:border-b-0">
            <Link href={`/coach/session/${s.id}`} className="flex min-w-0 flex-1 items-center gap-2 py-2">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-base font-bold text-fp-ink">{s.teamName}</span>
                <span className="block text-[13px] text-fp-ink-2">
                  {dayLabel(s.date, today)} · {s.inCount} in · {s.absentCount} absent
                </span>
              </span>
              <ChevronRight className="h-[18px] w-[18px] shrink-0 text-fp-ink-3" />
            </Link>
            <button
              type="button"
              onClick={() => confirm(s)}
              disabled={busy === s.id}
              className="flex h-11 shrink-0 items-center gap-1.5 rounded-xl bg-primary px-3 text-sm font-bold text-white hover:bg-fp-red-dark disabled:opacity-60"
            >
              {busy === s.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
              Confirm
            </button>
          </li>
        ))}
      </ul>
      <p className="px-1 text-xs text-fp-ink-3">Absences were filled in when each session ended. Tap a team to fix anyone first.</p>
    </section>
  )
}
