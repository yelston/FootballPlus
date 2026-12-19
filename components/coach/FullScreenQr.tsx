'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { X } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { untyped } from '@/lib/checkin/db'
import type { DayColour } from '@/lib/checkin/colour'
import { formatTime, todayInSingapore } from '@/lib/checkin/time'
import { useCheckinCode } from './useCheckinCode'

const POLL_MS = 10_000

type Latest = { name: string; team: string; at: string | null } | null

type AttRow = {
  player_id: string
  checked_in_at: string | null
  players: { firstName: string; lastName: string; preferredName: string | null } | null
  sessions: { teams: { name: string } | null } | null
}

/**
 * Full-screen QR for the coach to hold up on the field (mockup B). Today's colour
 * frames it so an old screenshot stands out; the ticker shows each scan landing.
 */
export function FullScreenQr({ colour, dateLabel }: { colour: DayColour; dateLabel: string }) {
  const { qr, code, minsLeft, failed } = useCheckinCode()
  const db = useMemo(() => untyped(createClient()), [])
  const [latest, setLatest] = useState<Latest>(null)
  const [count, setCount] = useState(0)

  const refresh = useCallback(async () => {
    const { data } = await db
      .from('session_attendance')
      .select('player_id, checked_in_at, players(firstName, lastName, preferredName), sessions!inner(session_date, source, teams(name))')
      .eq('sessions.session_date', todayInSingapore())
      .eq('sessions.source', 'app')
      .in('status', ['present', 'late'])
      .order('checked_in_at', { ascending: false })
      .limit(500)
    const rows = (data || []) as unknown as AttRow[]
    setCount(rows.length)
    const r = rows[0]
    setLatest(
      r
        ? {
            name: r.players ? `${r.players.preferredName || r.players.firstName} ${r.players.lastName.charAt(0)}.` : 'A player',
            team: r.sessions?.teams?.name || '',
            at: r.checked_in_at,
          }
        : null
    )
  }, [db])

  useEffect(() => {
    refresh()
    const t = setInterval(() => {
      if (document.visibilityState === 'visible') refresh()
    }, POLL_MS)
    return () => clearInterval(t)
  }, [refresh])

  return (
    <div className="fixed inset-0 z-50 flex flex-col p-3" style={{ background: colour.hex }}>
      <div className="flex flex-1 flex-col items-center gap-3 overflow-y-auto rounded-[22px] bg-white px-5 pb-5 pt-4">
        <div className="flex w-full items-center gap-3">
          <Image src="/images/logo/FP Logo.png" alt="Football Plus" width={44} height={31} className="h-[31px] w-auto" />
          <div className="min-w-0 flex-1">
            <p className="text-[13px] font-semibold text-fp-ink-2">{dateLabel}</p>
            <p className="text-xs font-bold uppercase tracking-[0.08em]" style={{ color: colour.hex }}>
              Today&apos;s colour · {colour.name}
            </p>
          </div>
          <Link
            href="/coach"
            aria-label="Close full screen"
            className="flex h-11 w-11 items-center justify-center rounded-full bg-secondary text-fp-ink"
          >
            <X className="h-5 w-5" />
          </Link>
        </div>

        <h1 className="font-display text-[40px] leading-none text-fp-ink">Scan to check in</h1>

        {failed ? (
          <p className="text-center text-[15px] text-fp-ink-2">
            The QR code couldn&apos;t load. Go back and check players in from their team.
          </p>
        ) : (
          <div className="aspect-square w-full max-w-[min(88vw,58vh)]">
            {qr ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={qr} alt="Check-in QR code for every team" className="h-full w-full" />
            ) : (
              <div className="h-full w-full animate-pulse rounded-xl bg-secondary" />
            )}
          </div>
        )}

        {!failed && (
          <>
            <p className="text-[13px] text-fp-ink-2">Can&apos;t scan? Type this code</p>
            <p className="-mt-2 font-display text-3xl tracking-[0.12em] text-fp-ink">{code || '········'}</p>
            <p className="text-[13px] text-fp-ink-2">Every team · new code in {minsLeft || '…'} min · screen stays on</p>
          </>
        )}
      </div>

      <div className="mt-3 flex min-h-[56px] items-center gap-3 rounded-[18px] bg-black/25 px-4 text-white" aria-live="polite">
        <span className="min-w-0 flex-1 truncate text-[15px]">
          {latest ? (
            <>
              <b>{latest.name}</b> just checked in{latest.team ? ` · ${latest.team}` : ''}
              {latest.at ? ` · ${formatTime(latest.at)}` : ''}
            </>
          ) : (
            'Waiting for the first scan…'
          )}
        </span>
        <span className="shrink-0 font-display text-2xl">
          {count} <span className="text-sm">in today</span>
        </span>
      </div>
    </div>
  )
}
