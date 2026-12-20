/** Superhero points (036). */
export interface PointRule {
  key: string
  label: string
  points: number
  kind: 'auto' | 'given'
  active: boolean
  sort_order: number
}

export interface PointAward {
  id: string
  rule_key: string
  label: string
  points: number
  note: string | null
  awarded_on: string
  created_at: string
  kind: 'auto' | 'given'
  can_remove: boolean
}

export interface PlayerPoints {
  earlier: number
  earned: number
  total: number
  recent: PointAward[]
}

export interface TeamPointsRow {
  player_id: string
  first_name: string
  last_name: string
  team_id: string
  team_name: string
  my_team: boolean
  earlier: number
  earned: number
  total: number
  today: number
}

export const fmt = (n: number) => new Intl.NumberFormat('en-SG').format(n)

export function shortDate(d: string) {
  return new Intl.DateTimeFormat('en-SG', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${d}T00:00:00Z`))
}

export interface TeamGoal {
  id: string
  team_id: string | null
  team_name: string | null
  title: string
  reward: string | null
  target_points: number
  points: number
  starts_on: string
  ends_on: string | null
  status: 'active' | 'achieved' | 'cancelled'
  achieved_on: string | null
  can_change: boolean
}
