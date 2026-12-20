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
  spent?: number
  balance?: number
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

export interface Reward {
  id: string
  title: string
  description: string | null
  sponsor: string | null
  cost: number
  stock: number | null
  active: boolean
}

export interface RewardRequest {
  id: string
  reward_id: string
  reward_title: string
  player_id: string
  player_name: string
  cost: number
  status: 'requested' | 'approved' | 'given' | 'declined' | 'cancelled'
  note: string | null
  created_at: string
  given_at: string | null
}

export const requestLabel: Record<RewardRequest['status'], string> = {
  requested: 'Waiting for staff',
  approved: 'Approved, to collect',
  given: 'Collected',
  declined: 'Declined, points back',
  cancelled: 'Cancelled, points back',
}
