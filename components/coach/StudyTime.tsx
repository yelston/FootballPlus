'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { BookOpen, Check, Loader2, Undo2 } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { untyped } from '@/lib/checkin/db'
import { formatTime } from '@/lib/checkin/time'
import type { DayColour } from '@/lib/checkin/colour'
import { useToast } from '@/components/ui/toast'
import { QrCard } from './QrCard'

const POLL_MS = 8000

export interface StudyRow {
  session_id: string | null
  player_id: string
  player_name: string
  mentor_name: string | null
  status: string | null
  checked_in_at: string | null
}

/**
 * Champions study time (030): one group for all Champions. A mentor or admin starts it,
 * shows the same QR, and Champions pick "Study time" when they scan. Private list.
 */
export function StudyTime({ initial, colour }: { initial: StudyRow[]; colour: DayColour }) {
  const db = useMemo(() => untyped(createClient()), [])
  const toast = useToast()
  const [rows, setRows] = useState<StudyRow[]>(initial)
  const [busy, setBusy] = useState<string | null>(null)
  const [undoFor, setUndoFor] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    const { data, error } = await db.rpc('study_time_today')
    if (!error && data) setRows(data as StudyRow[])
  }, [db])

  const open = !!rows[0]?.session_id

  useEffect(() => {
    if (!open) return
    const t = setInterval(() => {
      if (document.visibilityState === 'visible') refresh()
    }, POLL_MS)
    return () => clearInterval(t)
  }, [open, refresh])

  async function start() {
    setBusy('start')
    const { error } = await db.rpc('start_study_time')
    setBusy(null)
    if (error) return toast.error("Couldn't start study time. Try again.")
    refresh()
  }

  async function mark(r: StudyRow, undo: boolean) {
    setBusy(r.player_id)
    const { error } = await db.rpc('staff_study_check_in', { p_player_id: r.player_id, p_undo: undo })
    setBusy(null)
    setUndoFor(null)
    if (error) return toast.error(undo ? "That didn't undo. Try again." : `Couldn't check in ${r.player_name}. Try again.`)
    if (undo) toast.info(`${r.player_name} is no longer checked in`)
    else toast.success(`${r.player_name} checked in`)
    refresh()
  }

  const isIn = (r: StudyRow) => r.status === 'present' || r.status === 'late'
  const notIn = rows.filter((r) => !isIn(r))
  const inList = rows.filter(isIn).sort((a, b) => (b.checked_in_at || '').localeCompare(a.checked_in_at || ''))

  if (rows.length === 0) {
    return (
      <p className="rounded-[18px] bg-card px-4 py-4 text-[15px] text-fp-ink-2">
        No Champions yet. Admins tick Champion on a player&apos;s profile.
      </p>
    )
  }

  return (
    <div className="space-y-4">
      {!open ? (
        <section className="space-y-3 rounded-[22px] bg-card p-5">
          <p className="text-[15px] text-fp-ink-2">
            Start study time, then show the QR. Champions will see <b className="text-fp-ink">Study time</b> when they
            scan. It closes at the end of the day and anyone not in is marked absent.
          </p>
          <button
            type="button"
            onClick={start}
            disabled={busy === 'start'}
            className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary text-[15px] font-bold text-white hover:bg-fp-red-dark disabled:opacity-60"
          >
            {busy === 'start' ? <Loader2 className="h-5 w-5 animate-spin" /> : <BookOpen className="h-5 w-5" />}
            Start study time
          </button>
        </section>
      ) : (
        <QrCard colour={colour} />
      )}

      {notIn.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-xs font-bold uppercase tracking-wide text-fp-ink-3">
            Not in yet · {notIn.length} · tap to check in
          </h2>
          <ul className="rounded-[18px] bg-card">
            {notIn.map((r) => (
              <li key={r.player_id} className="flex min-h-[60px] items-center gap-3 border-b border-[#EDEDED] px-4 last:border-b-0">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-base font-semibold text-fp-ink">{r.player_name}</span>
                  {r.mentor_name && <span className="block text-[13px] text-fp-ink-2">Mentor {r.mentor_name}</span>}
                </span>
                <button
                  type="button"
                  onClick={() => mark(r, false)}
                  disabled={busy === r.player_id}
                  aria-label={`Check in ${r.player_name}`}
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-2 border-[#D4D4D4] text-fp-ink-3 hover:border-status-present hover:text-status-present disabled:opacity-60"
                >
                  {busy === r.player_id ? <Loader2 className="h-5 w-5 animate-spin" /> : <Check className="h-5 w-5" />}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="space-y-2">
        <h2 className="text-xs font-bold uppercase tracking-wide text-fp-ink-3">In · {inList.length}</h2>
        {inList.length === 0 ? (
          <p className="rounded-[18px] bg-card px-4 py-4 text-[15px] text-fp-ink-2">No one has checked in yet today.</p>
        ) : (
          <ul className="rounded-[18px] bg-card">
            {inList.map((r) => (
              <li key={r.player_id} className="border-b border-[#EDEDED] last:border-b-0">
                <button
                  type="button"
                  onClick={() => setUndoFor(undoFor === r.player_id ? null : r.player_id)}
                  className="flex min-h-[60px] w-full items-center gap-3 px-4 text-left"
                >
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-status-present text-white">
                    <Check className="h-5 w-5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-base font-semibold text-fp-ink">{r.player_name}</span>
                    <span className="block text-[13px] text-fp-ink-2">{formatTime(r.checked_in_at)}</span>
                  </span>
                </button>
                {undoFor === r.player_id && (
                  <div className="flex items-center gap-3 px-4 pb-3">
                    <span className="flex-1 text-[13px] text-fp-ink-2">Checked in by mistake?</span>
                    <button
                      type="button"
                      onClick={() => mark(r, true)}
                      disabled={busy === r.player_id}
                      className="flex h-10 items-center gap-1.5 rounded-xl border border-[#D4D4D4] px-3 text-sm font-semibold text-fp-ink disabled:opacity-60"
                    >
                      <Undo2 className="h-4 w-4" /> Undo check-in
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
      <p className="px-1 text-xs text-fp-ink-3">Only admins and mentors can see this list.</p>
    </div>
  )
}
