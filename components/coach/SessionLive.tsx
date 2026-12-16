'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import QRCode from 'qrcode'
import { Search } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { untyped } from '@/lib/checkin/db'
import { checkinCode, checkinUrl, currentStep, msUntilNextStep } from '@/lib/checkin/code'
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
        <QrPanel session={session} inCount={inCount} rosterCount={roster.length} />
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

      {editable && (
        <div className="fixed inset-x-0 bottom-0 z-20 border-t border-fp-line bg-card/95 p-3 backdrop-blur md:static md:border-0 md:bg-transparent md:p-0">
          <div className="mx-auto max-w-xl">
            <Button className="w-full" size="lg" onClick={() => setConfirmOpen(true)}>
              Confirm session
            </Button>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title="Confirm this session?"
        description={`${inCount} of ${roster.length} checked in. Anyone not marked will be recorded as absent. You can still change it later from the team list.`}
        confirmLabel="Confirm"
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

function QrPanel({ session, inCount, rosterCount }: { session: SessionRow; inCount: number; rosterCount: number }) {
  const db = useMemo(() => untyped(createClient()), [])
  const [key, setKey] = useState<{ secret: string; interval: number } | null>(null)
  const [failed, setFailed] = useState(false)
  const [qr, setQr] = useState<string | null>(null)
  const [code, setCode] = useState<string>('')
  const [minsLeft, setMinsLeft] = useState<number>(0)
  const stepRef = useRef<number | null>(null)

  useEffect(() => {
    let cancelled = false
    db.rpc('get_session_checkin_key', { p_session_id: session.id }).then(({ data, error }) => {
      if (cancelled) return
      const row = Array.isArray(data) ? data[0] : data
      if (error || !row) {
        setFailed(true)
        return
      }
      setKey({ secret: row.secret_hex, interval: row.interval_seconds })
    })
    return () => {
      cancelled = true
    }
  }, [db, session.id])

  // Recompute the code when the step changes; tick every 15 s for the countdown.
  useEffect(() => {
    if (!key) return
    let cancelled = false
    async function tick() {
      const now = Date.now()
      setMinsLeft(Math.max(1, Math.ceil(msUntilNextStep(now, key!.interval) / 60_000)))
      const step = currentStep(now, key!.interval)
      if (step === stepRef.current) return
      stepRef.current = step
      const c = await checkinCode(key!.secret, session.id, step)
      const url = checkinUrl(window.location.origin, session.id, c)
      const img = await QRCode.toDataURL(url, { margin: 1, width: 560, errorCorrectionLevel: 'M' })
      if (!cancelled) {
        setCode(c)
        setQr(img)
      }
    }
    tick()
    const t = setInterval(tick, 15_000)
    return () => {
      cancelled = true
      clearInterval(t)
    }
  }, [key, session.id])

  // Keep the screen awake while the QR is showing, where the browser allows it.
  useEffect(() => {
    let lock: { release: () => Promise<void> } | null = null
    const nav = navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } }
    async function request() {
      try {
        if (nav.wakeLock && document.visibilityState === 'visible') lock = await nav.wakeLock.request('screen')
      } catch {
        // Not supported or refused: the QR still works, the screen may just dim.
      }
    }
    request()
    document.addEventListener('visibilitychange', request)
    return () => {
      document.removeEventListener('visibilitychange', request)
      lock?.release().catch(() => {})
    }
  }, [])

  if (failed) {
    return (
      <div className="rounded-card bg-card p-5 text-sm text-fp-ink-2">
        The QR code couldn&apos;t load. You can still check players in from the team list.
      </div>
    )
  }

  return (
    <div className="rounded-card bg-card p-5 text-center">
      <div className="mx-auto aspect-square w-full max-w-[320px] rounded-2xl bg-white p-2">
        {qr ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={qr} alt="Check-in QR code" className="h-full w-full" />
        ) : (
          <div className="h-full w-full animate-pulse rounded-xl bg-secondary" />
        )}
      </div>
      <p className="mt-4 font-display text-3xl tracking-wider text-fp-ink">{code || '········'}</p>
      <p className="mt-1 text-sm text-fp-ink-2">
        Players scan with their phone. New code in {minsLeft} min.
      </p>
      <p className="mt-3 text-sm font-semibold text-fp-ink">
        {inCount} of {rosterCount} checked in
      </p>
    </div>
  )
}
