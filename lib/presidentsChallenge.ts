/** President's Challenge report (042): totals for any date range. */
export interface AttendanceBlock {
  records: number
  attended: number
  children: number
  rate: number | null
}

export interface PresidentsChallengeReport {
  from: string
  to: string
  champions: { in_range: number; started_in_range: number; left_in_range: number; on_end_date: number; by_age: Record<string, number> }
  training: AttendanceBlock
  study: AttendanceBlock
  surveys: {
    pre_answered: number
    post_answered: number
    both: number
    pre_average: number | null
    post_average: number | null
    improved: number
    same: number
    lower: number
  }
  retention: { started_a_year_before: number; still_flagged: number; came_in_last_60_days: number }
}

/** The grant runs Aug 2026 to Jun 2028 (brief). */
export const GRANT_START = '2026-08-01'
export const GRANT_END = '2028-06-30'
