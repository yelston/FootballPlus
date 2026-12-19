'use client'

import Image from 'next/image'
import { todayLabel } from '@/lib/checkin/colour'
import { useCheckinCode } from './useCheckinCode'

/** The shared check-in QR as a card (used on the session screen). */
export function QrPanel({ footer }: { footer?: string }) {
  const { qr, code, minsLeft, failed } = useCheckinCode()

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
