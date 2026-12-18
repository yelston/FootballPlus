'use client'

import Image from 'next/image'
import { useEffect, useMemo, useRef, useState } from 'react'
import QRCode from 'qrcode'
import { createClient } from '@/lib/supabase/client'
import { untyped } from '@/lib/checkin/db'
import { checkinCode, checkinUrl, currentStep, msUntilNextStep } from '@/lib/checkin/code'

/**
 * The shared check-in QR. Same code on every coach's phone; it changes every
 * 30 minutes. Computed on the phone, so it keeps working without signal once loaded.
 */
export function QrPanel({ footer }: { footer?: string }) {
  const db = useMemo(() => untyped(createClient()), [])
  const [key, setKey] = useState<{ secret: string; interval: number } | null>(null)
  const [failed, setFailed] = useState(false)
  const [qr, setQr] = useState<string | null>(null)
  const [code, setCode] = useState('')
  const [minsLeft, setMinsLeft] = useState(0)
  const stepRef = useRef<number | null>(null)

  useEffect(() => {
    let cancelled = false
    db.rpc('get_checkin_key').then(({ data, error }) => {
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
  }, [db])

  // Recompute the code when the step changes; tick every 15 s for the countdown.
  useEffect(() => {
    if (!key) return
    const { secret, interval } = key
    let cancelled = false
    async function tick() {
      const now = Date.now()
      setMinsLeft(Math.max(1, Math.ceil(msUntilNextStep(now, interval) / 60_000)))
      const step = currentStep(now, interval)
      if (step === stepRef.current) return
      stepRef.current = step
      const c = await checkinCode(secret, step)
      const img = await QRCode.toDataURL(checkinUrl(window.location.origin, c), {
        margin: 1,
        width: 560,
        errorCorrectionLevel: 'M',
      })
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
  }, [key])

  // Keep the screen awake while the QR is showing, where the browser allows it.
  useEffect(() => {
    let lock: { release: () => Promise<void> } | null = null
    const nav = navigator as Navigator & {
      wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> }
    }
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
      <div className="mb-4 flex items-center justify-center gap-3">
        <Image src="/images/logo/FP Logo.png" alt="Football Plus" width={56} height={40} className="h-10 w-auto" priority />
        <p className="text-left font-display text-xl leading-tight text-fp-ink" suppressHydrationWarning>
          {todayLabel()}
        </p>
      </div>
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
        Same code for every team. New code in {minsLeft} min.
      </p>
      {footer && <p className="mt-3 text-sm font-semibold text-fp-ink">{footer}</p>}
    </div>
  )
}

// e.g. "Friday, 18 Dec" in Singapore time, whatever the device's zone.
function todayLabel() {
  return new Intl.DateTimeFormat('en-SG', {
    timeZone: 'Asia/Singapore',
    weekday: 'long',
    day: 'numeric',
    month: 'short',
  }).format(new Date())
}
