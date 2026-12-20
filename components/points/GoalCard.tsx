import { Trophy } from 'lucide-react'
import { fmt, shortDate, type TeamGoal } from '@/lib/points'

/** One goal with its progress bar. Used by staff and families. */
export function GoalCard({ goal, children }: { goal: TeamGoal; children?: React.ReactNode }) {
  const pct = Math.min(100, Math.round((goal.points / goal.target_points) * 100))
  const done = goal.status === 'achieved'
  return (
    <article className={`space-y-2 rounded-card p-4 ${goal.status === 'cancelled' ? 'bg-card opacity-60' : 'bg-card'}`}>
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className="text-[12px] font-bold uppercase tracking-wide text-fp-ink-3">{goal.team_name || 'Whole club'}</p>
          <p className="text-[17px] font-bold text-fp-ink">{goal.title}</p>
          {goal.reward && <p className="text-[14px] text-fp-ink-2">Unlocks: {goal.reward}</p>}
        </div>
        {done && (
          <span className="flex shrink-0 items-center gap-1 rounded-full bg-status-present/10 px-2.5 py-1 text-xs font-bold text-status-present">
            <Trophy className="h-3.5 w-3.5" /> Reached
          </span>
        )}
        {goal.status === 'cancelled' && (
          <span className="shrink-0 rounded-full bg-[#EDEDED] px-2.5 py-1 text-xs font-bold text-fp-ink-3">Stopped</span>
        )}
      </div>
      <div className="h-3 overflow-hidden rounded-full bg-[#EDEDEB]" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
        <div className={`h-full rounded-full ${done ? 'bg-status-present' : 'bg-primary'}`} style={{ width: `${pct}%` }} />
      </div>
      <p className="flex justify-between text-[13px] text-fp-ink-2">
        <span>
          <b className="text-fp-ink">{fmt(goal.points)}</b> of {fmt(goal.target_points)} points
        </span>
        <span>
          {done && goal.achieved_on
            ? `Reached ${shortDate(goal.achieved_on)}`
            : goal.ends_on
              ? `Until ${shortDate(goal.ends_on)}`
              : `Since ${shortDate(goal.starts_on)}`}
        </span>
      </p>
      {children}
    </article>
  )
}
