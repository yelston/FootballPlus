import Link from 'next/link'
import { ChevronRight } from 'lucide-react'
import { cn } from '@/lib/utils'

interface SessionCardProps {
  team: string
  kind: string
  time: string
  venue: string
  checkedIn?: number
  expected?: number
  href?: string
  live?: boolean
  className?: string
}

/** One training session or match: team, time, venue and live check-in count. */
export function SessionCard({
  team,
  kind,
  time,
  venue,
  checkedIn,
  expected,
  href,
  live,
  className,
}: SessionCardProps) {
  const body = (
    <div className={cn('flex min-h-[76px] items-center gap-3 rounded-card bg-card p-4', className)}>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          {live && (
            <span className="inline-flex h-6 items-center rounded-full bg-fp-red px-2 text-[11px] font-bold uppercase tracking-wide text-white">
              Live
            </span>
          )}
          <p className="truncate text-base font-bold text-fp-ink">{team}</p>
        </div>
        <p className="mt-0.5 truncate text-sm text-fp-ink-2">
          {kind} · {time} · {venue}
        </p>
      </div>
      {typeof checkedIn === 'number' && typeof expected === 'number' && (
        <p className="shrink-0 text-right">
          <span className="font-display text-2xl text-fp-ink">{checkedIn}</span>
          <span className="text-sm text-fp-ink-3">/{expected}</span>
        </p>
      )}
      {href && <ChevronRight className="h-5 w-5 shrink-0 text-fp-ink-3" aria-hidden="true" />}
    </div>
  )
  return href ? (
    <Link href={href} className="block rounded-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
      {body}
    </Link>
  ) : (
    body
  )
}
