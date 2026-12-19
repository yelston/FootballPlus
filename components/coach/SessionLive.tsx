'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Search } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { untyped } from '@/lib/checkin/db'
import { QrPanel } from './QrPanel'
import { isLateNow } from '@/lib/checkin/time'
import type { CheckinStatus, RosterPlayer, SessionAttendanceRow, SessionRow } from '@/lib/checkin/types'
import { StatusChip } from '@/components/fp'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { useToast } from '@/components/ui/toast'
import { cn } from '@/lib/utils'

const POLL_MS = 8000
const ATTENDANCE_COLUMNS = 'id, session_id, player_id, status, reason, reason_note, method, checked_in_at'

interface Props {
  session: SessionRow
  roster: RosterPlayer[]
  initialAttendance: SessionAttendanceRow[]
}

function displayName(p: RosterPlayer) {
  return `${p.preferredName || p.firstName} ${p.lastName}`.trim()
}

export function SessionLive({ session, roster, initialAttendance }: Props) {
  const router = useRouter()
  const toast = useToast()
  const db = useMemo(() => untyped(createClient()), [])
  const editable = session.status === 'open' || session.status === 'scheduled' || session.status === 'closed'

  const [tab, setTab] = useState<'qr' | 'list'>(editable ? 'qr' : 'list')
  const [rows, setRows] = useState<SessionAttendanceRow[]>(initialAttendance)
  const [openPlayer, setOpenPlayer] = useState<string | null>(null)
  const [busyPlayer, setBusyPlayer] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [confirming, setConfirming] = useState(false)

  const byPlayer = useMemo(() => new Map(rows.map((r) => [r.player_id, r])), [rows])
  const inCount = rows.filter((r) => r.status === 'present' || r.status === 'late').length

  const refresh = useCallback(async () => {
    const { data } = await db.from('session_attendance').select(ATTENDANCE_COLUMNS).eq('session_id', session.id)
    if (data) setRows(data as SessionAttendanceRow[])
  }, [db, session.id])

  // Keep the list fresh while players scan.
  useEffect(() => {
    if (!editable) return
    const t = setInterval(() => {
      if (document.visibilityState === 'visible') refresh()
    }, POLL_MS)
    return () => clearInterval(t)
  }, [editable, refresh])

  async function mark(playerId: string, status: CheckinStatus) {
    setBusyPlayer(playerId)
    const { error } = await db.from('session_attendance').upsert(
      {
        session_id: session.id,
        player_id: playerId,
        status,
        method: 'coach_manual',
        checked_in_at: status === 'excused' ? null : new Date().toISOString(),
      },
      { onConflict: 'session_id,player_id' }
    )
    setBusyPlayer(null)
    if (error) {
      toast.error("That didn't save. Try again.")
      return
    }
    setOpenPlayer(null)
    refresh()
  }

  async function undo(playerId: string) {
    const row = byPlayer.get(playerId)
    if (!row) return
    setBusyPlayer(playerId)
    const { error } = await db.from('session_attendance').delete().eq('id', row.id)
    setBusyPlayer(null)
    if (error) {
      toast.error("That didn't save. Try again.")
      return
    }
    setOpenPlayer(null)
    refresh()
  }

  async function confirmSession() {
    setConfirming(true)
    const { data, error } = await db.rpc('confirm_session', { p_session_id: session.id })
    setConfirming(false)
    setConfirmOpen(false)
    if (error) {
      toast.error("Couldn't confirm the session. Try again.")
      return
    }
    toast.success(data ? `Session confirmed. ${data} marked absent.` : 'Session confirmed.')
    router.push('/coach')
    router.refresh()
  }

  const q = query.trim().toLowerCase()
  const filtered = q ? roster.filter((p) => displayName(p).toLowerCase().includes(q)) : roster
  const notIn = filtered.filter((p) => !byPlayer.has(p.id))
  const marked = filtered.filter((p) => byPlayer.has(p.id))
  const suggestLate = isLateNow(session.starts_at)

  return (
    <div className="space-y-4">
      {editable && (
        <div className="grid grid-cols-2 gap-1 rounded-2xl bg-secondary p-1" role="tablist">
          {(['qr', 'list'] as const).map((t) => (
            <button
              key={t}
              role="tab"
              aria-selected={tab === t}
              onClick={() => setTab(t)}
              className={cn(
                'h-11 rounded-xl text-sm font-semibold transition-colors',
                tab === t ? 'bg-card text-fp-ink shadow-sm' : 'text-fp-ink-2'
              )}
            >
              {t === 'qr' ? 'Show QR' : `Team list (${inCount}/${roster.length})`}
            </button>
          ))}
        </div>
      )}

      {tab === 'qr' && editable ? (
        <QrPanel footer={`${inCount} of ${roster.length} checked in`} />
      ) : (
        <div className="space-y-4">
          {!editable && (
            <p className="rounded-card bg-card p-4 text-sm text-fp-ink-2">
              This session is {session.status}. {inCount} of {roster.length} checked in.
            </p>
          )}
          {roster.length > 8 && (
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-fp-ink-3" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Find a player"
                className="pl-9"
              />
            </div>
          )}
          {roster.length === 0 && (
            <p className="rounded-card bg-card p-4 text-sm text-fp-ink-2">No players are on this team yet.</p>
          )}
          {notIn.length > 0 && (
            <PlayerGroup title={`Not in yet (${notIn.length})`}>
              {notIn.map((p) => (
                <PlayerRow
                  key={p.id}
                  player={p}
                  row={undefined}
                  open={openPlayer === p.id}
                  busy={busyPlayer === p.id}
                  editable={editable}
                  suggestLate={suggestLate}
                  onToggle={() => setOpenPlayer(openPlayer === p.id ? null : p.id)}
                  onMark={(s) => mark(p.id, s)}
                  onUndo={() => undo(p.id)}
                />
              ))}
            </PlayerGroup>
          )}
          {marked.length > 0 && (
            <PlayerGroup title={`Checked in (${marked.length})`}>
              {marked.map((p) => (
                <PlayerRow
                  key={p.id}
                  player={p}
                  row={byPlayer.get(p.id)}
                  open={openPlayer === p.id}
                  busy={busyPlayer === p.id}
                  editable={editable}
                  suggestLate={suggestLate}
                  onToggle={() => setOpenPlayer(openPlayer === p.id ? null : p.id)}
                  onMark={(s) => mark(p.id, s)}
                  onUndo={() => undo(p.id)}
                />
              ))}
            </PlayerGroup>
          )}
        </div>
      )}

      {session.status === 'closed' ? (
        // The session ended: absences were filled in automatically (027). One tap confirms.
        <div className="space-y-1">
          <Button className="w-full" size="lg" onClick={confirmSession} disabled={confirming}>
            {confirming ? 'Confirming…' : 'Confirm session'}
          </Button>
          <p className="text-center text-xs text-fp-ink-3">
            Anyone who didn&apos;t check in was marked absent when the session ended. Fix anyone above first.
          </p>
        </div>
      ) : (
        editable && (
          // Scans count straight away; this only records who didn't come (optional).
          <div className="space-y-1">
            <Button variant="outline" className="w-full" onClick={() => setConfirmOpen(true)}>
              Mark everyone else absent
            </Button>
            <p className="text-center text-xs text-fp-ink-3">Optional. Absences are also filled in when the session ends.</p>
          </div>
        )
      )}

      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title="Mark everyone else absent?"
        description={`${inCount} of ${roster.length} checked in. Anyone not marked will be recorded as absent. You can still change it later from the team list.`}
        confirmLabel="Mark absent"
        loading={confirming}
        onConfirm={confirmSession}
      />
    </div>
  )
}

function PlayerGroup({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="mb-2 px-1 text-xs font-semibold uppercase tracking-wide text-fp-ink-3">{title}</h2>
      <ul className="divide-y divide-fp-line overflow-hidden rounded-card bg-card">{children}</ul>
    </section>
  )
}

function PlayerRow({
  player,
  row,
  open,
  busy,
  editable,
  suggestLate,
  onToggle,
  onMark,
  onUndo,
}: {
  player: RosterPlayer
  row: SessionAttendanceRow | undefined
  open: boolean
  busy: boolean
  editable: boolean
  suggestLate: boolean
  onToggle: () => void
  onMark: (s: CheckinStatus) => void
  onUndo: () => void
}) {
  return (
    <li>
      <button
        type="button"
        disabled={!editable}
        onClick={onToggle}
        className="flex min-h-[56px] w-full items-center justify-between gap-3 px-4 py-2 text-left"
      >
        <span className="min-w-0 truncate text-[15px] font-medium text-fp-ink">{displayName(player)}</span>
        <span className="flex shrink-0 items-center gap-2">
          {row?.method === 'qr' && <span className="text-xs text-fp-ink-3">scanned</span>}
          <StatusChip status={row ? row.status : 'pending'} />
        </span>
      </button>
      {open && editable && (
        <div className="flex flex-wrap gap-2 px-4 pb-3">
          <Button
           
            variant={suggestLate ? 'outline' : 'default'}
            disabled={busy}
            onClick={() => onMark('present')}
          >
            Present
          </Button>
          <Button
           
            variant={suggestLate ? 'default' : 'outline'}
            disabled={busy}
            onClick={() => onMark('late')}
          >
            Late
          </Button>
          <Button variant="outline" disabled={busy} onClick={() => onMark('excused')}>
            Excused
          </Button>
          {row && (
            <Button variant="ghost" disabled={busy} onClick={onUndo}>
              Undo
            </Button>
          )}
        </div>
      )}
    </li>
  )
}
