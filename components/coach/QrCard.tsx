'use client'

import Link from 'next/link'
import { Maximize } from 'lucide-react'
import type { DayColour } from '@/lib/checkin/colour'
import { useCheckinCode } from './useCheckinCode'

/** Coach home: the one check-in QR for every team, with today's colour. */
export function QrCard({ colour }: { colour: DayColour }) {
  const { qr, code, minsLeft, failed } = useCheckinCode()

  return (
    <section aria-label="Check-in QR" className="overflow-hidden rounded-[22px] bg-card">
      <div
        className="flex h-[30px] items-center justify-center text-xs font-bold uppercase tracking-[0.08em] text-white"
        style={{ background: colour.hex }}
      >
        Today&apos;s colour · {colour.name}
      </div>
      {failed ? (
        <p className="p-5 text-sm text-fp-ink-2">
          The QR code couldn&apos;t load. You can still check players in from a team below.
        </p>
      ) : (
        <div className="flex flex-col items-center gap-3 p-4">
          <div className="aspect-square w-full max-w-[240px]">
            {qr ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={qr} alt="Check-in QR code for every team" className="h-full w-full" />
            ) : (
              <div className="h-full w-full animate-pulse rounded-xl bg-secondary" />
            )}
          </div>
          <div className="flex w-full items-center gap-3">
            <div className="min-w-0 flex-1">
              <p className="text-xs text-fp-ink-2">Can&apos;t scan? Type this code</p>
              <p className="font-display text-xl tracking-wider text-fp-ink">{code || '········'}</p>
              <p className="mt-0.5 text-xs text-fp-ink-3">Every team · new code in {minsLeft || '…'} min</p>
            </div>
            <Link
              href="/coach/qr"
              className="flex h-11 shrink-0 items-center gap-1.5 rounded-xl bg-primary px-4 text-[15px] font-bold text-white hover:bg-fp-red-dark"
            >
              <Maximize className="h-[18px] w-[18px]" /> Full screen
            </Link>
          </div>
        </div>
      )}
    </section>
  )
}
