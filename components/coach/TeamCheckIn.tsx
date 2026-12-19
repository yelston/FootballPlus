'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { Check, Loader2, Undo2 } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { untyped } from '@/lib/checkin/db'
import { formatTime } from '@/lib/checkin/time'
import { loadTeamIns, type InRow } from '@/lib/checkin/teamIns'
import type { RosterPlayer } from '@/lib/checkin/types'
import { useToast } from '@/components/ui/toast'
import { cn } from '@/lib/utils'

const POLL_MS = 8000


function displayName(p: RosterPlayer) {
  return `${p.preferredName || p.firstName} ${p.lastName}`.trim()
}

/**
 * One team today (mockup D). Not-in players first with a big check-in button; the
 * in list shows how each player got in, and a tap undoes a mistake.
 */
export function TeamCheckIn({
  teamId,
  roster,
  initialIns,
  canHelp,
}: {
  teamId: string
  roster: RosterPlayer[]
  initialIns: InRow[]
  canHelp: boolean
}) {
  const db = useMemo(() => untyped(createClient()), [])
  const toast = useToast()
  const [ins, setIns] = useState<InRow[]>(initialIns)
  const [busy, setBusy] = useState<string | null>(null)
  const [undoFor, setUndoFor] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    const rows = await loadTeamIns(db, teamId)
    if (rows) setIns(rows)
  }, [db, teamId])

  useEffect(() => {
    const t = setInterval(() => {
      if (document.visibilityState === 'visible') refresh()
    }, POLL_MS)
    return () => clearInterval(t)
  }, [refresh])

  // One row per player: the earliest check-in today.
  const inByPlayer = useMemo(() => {
    const m = new Map<string, InRow>()
    for (const r of ins) {
      const cur = m.get(r.player_id)
      if (!cur || (r.checked_in_at || '') < (cur.checked_in_at || '')) m.set(r.player_id, r)
    }
    return m
  }, [ins])

  const notIn = roster.filter((p) => !inByPlayer.has(p.id))
  const inList = roster
    .filter((p) => inByPlayer.has(p.id))
    .sort((a, b) => (inByPlayer.get(b.id)?.checked_in_at || '').localeCompare(inByPlayer.get(a.id)?.checked_in_at || ''))

  async function checkIn(p: RosterPlayer) {
    setBusy(p.id)
    const { error } = await db.rpc('staff_check_in', { p_team_id: teamId, p_player_id: p.id })
    setBusy(null)
    if (error) {
      toast.error(`Couldn't check in ${p.preferredName || p.firstName}. Try again.`)
      return
    }
    toast.success(`${displayName(p)} checked in`)
    refresh()
  }

  async function undo(p: RosterPlayer) {
    setBusy(p.id)
    const { error } = await db.rpc('staff_undo_check_in', { p_team_id: teamId, p_player_id: p.id })
    setBusy(null)
    setUndoFor(null)
    if (error) {
      toast.error("That didn't undo. Try again.")
      return
    }
    toast.info(`${displayName(p)} is no longer checked in`)
    refresh()
  }

  const sessionId = ins[0]?.session_id

  return (
    <div className="space-y-4">
      {notIn.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-xs font-bold uppercase tracking-wide text-fp-ink-3">
            Not in yet · {notIn.length}
            {canHelp && ' · tap to check in'}
          </h2>
          <ul className="rounded-[18px] bg-card">
            {notIn.map((p) => (
              <li key={p.id} className="flex min-h-[60px] items-center gap-3 border-b border-[#EDEDED] px-4 last:border-b-0">
                <span className="min-w-0 flex-1 truncate text-base font-semibold text-fp-ink">{displayName(p)}</span>
                {canHelp && (
                  <button
                    type="button"
                    onClick={() => checkIn(p)}
                    disabled={busy === p.id}
                    aria-label={`Check in ${displayName(p)}`}
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-2 border-[#D4D4D4] text-fp-ink-3 hover:border-status-present hover:text-status-present disabled:opacity-60"
                  >
                    {busy === p.id ? <Loader2 className="h-5 w-5 animate-spin" /> : <Check className="h-5 w-5" />}
                  </button>
                )}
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
            {inList.map((p) => {
              const r = inByPlayer.get(p.id)!
              const open = undoFor === p.id
              return (
                <li key={p.id} className="border-b border-[#EDEDED] last:border-b-0">
                  <button
                    type="button"
                    disabled={!canHelp}
                    onClick={() => setUndoFor(open ? null : p.id)}
                    className="flex min-h-[60px] w-full items-center gap-3 px-4 text-left"
                  >
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-status-present text-white">
                      <Check className="h-5 w-5" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-base font-semibold text-fp-ink">{displayName(p)}</span>
                      <span className="block text-[13px] text-fp-ink-2">
                        {r.method === 'coach_manual' ? 'By hand' : 'QR'} · {formatTime(r.checked_in_at)}
                      </span>
                    </span>
                  </button>
                  {open && (
                    <div className="flex items-center gap-3 px-4 pb-3">
                      <span className="flex-1 text-[13px] text-fp-ink-2">Checked in by mistake?</span>
                      <button
                        type="button"
                        onClick={() => undo(p)}
                        disabled={busy === p.id}
                        className={cn(
                          'flex h-10 items-center gap-1.5 rounded-xl border border-[#D4D4D4] px-3 text-sm font-semibold text-fp-ink',
                          busy === p.id && 'opacity-60'
                        )}
                      >
                        <Undo2 className="h-4 w-4" /> Undo check-in
                      </button>
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </section>

      {canHelp && sessionId && notIn.length > 0 && (
        <p className="text-center">
          <Link
            href={`/coach/session/${sessionId}`}
            className="inline-flex min-h-[44px] items-center text-sm font-semibold text-fp-ink-2 underline underline-offset-2"
          >
            Session over? Mark the rest absent
          </Link>
        </p>
      )}
    </div>
  )
}
