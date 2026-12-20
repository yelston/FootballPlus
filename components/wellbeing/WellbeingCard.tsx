import { HeartPulse } from 'lucide-react'
import { FACES } from '@/lib/wellbeing'
import { shortDate } from '@/lib/points'

export interface WellbeingRow {
  session_date: string
  team_name: string
  score: number
  created_at: string
}

/** Recent wellbeing answers (041). Only admins, the mentor and the team's staff get rows. */
export function WellbeingCard({ rows, name }: { rows: WellbeingRow[]; name: string }) {
  if (rows.length === 0) return null
  const avg = rows.reduce((n, r) => n + r.score, 0) / rows.length
  return (
    <section className="mt-4 rounded-card bg-card p-4">
      <div className="flex items-center gap-2">
        <HeartPulse className="h-5 w-5 text-primary" />
        <h2 className="flex-1 text-[17px] font-bold text-fp-ink">How {name} has been feeling</h2>
        <span className="text-[13px] text-fp-ink-2">Average {avg.toFixed(1)} of 5</span>
      </div>
      <ul className="mt-3 flex flex-wrap gap-2">
        {rows.map((r) => (
          <li
            key={r.created_at}
            title={`${r.score} of 5 · ${r.team_name}`}
            className={`flex w-16 flex-col items-center rounded-xl px-2 py-1.5 ${r.score <= 2 ? 'bg-status-absent-bg' : 'bg-[#F4F4F2]'}`}
          >
            <span className="text-xl" aria-hidden>
              {FACES[r.score - 1]}
            </span>
            <span className="text-[12px] font-semibold text-fp-ink">{r.score}</span>
            <span className="text-[11px] text-fp-ink-3">{shortDate(r.session_date)}</span>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-[12px] text-fp-ink-3">Asked after each check-in. Only admins, the mentor and this team&apos;s staff see this.</p>
    </section>
  )
}
