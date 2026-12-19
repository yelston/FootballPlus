'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import QRCode from 'qrcode'
import { createClient } from '@/lib/supabase/client'
import { untyped } from '@/lib/checkin/db'
import { checkinCode, checkinUrl, currentStep, msUntilNextStep } from '@/lib/checkin/code'

/**
 * The shared check-in code and its QR image. Same code on every coach's phone; it
 * changes every 30 minutes. Computed on the phone, so it keeps working without
 * signal once loaded. Also keeps the screen awake while showing, where allowed.
 */
export function useCheckinCode() {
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
        width: 640,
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

  return { qr, code, minsLeft, failed }
}
