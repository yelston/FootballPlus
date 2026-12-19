import Link from 'next/link'
import { ChevronRight } from 'lucide-react'
import type { TodayTeam } from '@/lib/checkin/today'
import { cn } from '@/lib/utils'

/** One team in a white list: dot, name, optional subtitle, today's count. */
export function TeamRow({ team, subtitle, compact }: { team: TodayTeam; subtitle?: string; compact?: boolean }) {
  const active = team.inCount > 0
  return (
    <li className="border-b border-[#EDEDED] last:border-b-0">
      <Link
        href={`/coach/team/${team.id}`}
        className={cn('flex items-center gap-3 px-4 text-fp-ink', compact ? 'min-h-[48px]' : 'min-h-[56px]')}
      >
        <span className={cn('h-2 w-2 shrink-0 rounded-full', active ? 'bg-status-present' : 'bg-[#D4D4D4]')} />
        <span className="min-w-0 flex-1">
          <span className={cn('block truncate', compact ? 'text-[15px]' : 'text-base font-bold')}>{team.name}</span>
          {subtitle && <span className="block text-[13px] text-fp-ink-2">{subtitle}</span>}
        </span>
        {(!compact || active) && (
          <span className={cn('font-display text-2xl', !active && 'text-fp-ink-3')}>
            {team.inCount}
            <span className="text-[15px] text-fp-ink-3">/{team.roster}</span>
          </span>
        )}
        <ChevronRight className="h-[18px] w-[18px] shrink-0 text-fp-ink-3" />
      </Link>
    </li>
  )
}
