/** Coach reviews (035). */
export interface ReviewStatusRow {
  player_id: string
  first_name: string
  last_name: string
  team_id: string
  team_name: string
  my_team: boolean
  last_review: string | null
  reviews: number
  due: boolean
}

export interface ReviewEntry {
  id: string
  review_date: string
  strengths: string | null
  development_focus: string | null
  summary: string | null
  reviewed_by: string | null
  reviewer_name: string | null
  can_change: boolean
}

export function niceDate(d: string) {
  return new Intl.DateTimeFormat('en-SG', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(`${d}T00:00:00Z`)
  )
}
