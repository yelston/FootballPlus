/** Leadership badges (046): one role log for the Players to Leaders pathway. */

export interface LeadershipRole {
  key: string
  label: string
  description: string | null
  ongoing: boolean
  needs_buddy: boolean
  points: number
  active: boolean
  sort_order: number
}

export interface Badge {
  role_key: string
  label: string
  description: string | null
  times: number
  current: boolean
  first_on: string
  last_on: string
}

export interface RoleEntry {
  id: string
  player_id: string
  player_name: string
  role_key: string
  role_label: string
  ongoing: boolean
  team_id: string | null
  team_name: string | null
  buddy_name: string | null
  started_on: string
  ended_on: string | null
  note: string | null
  given_by_name: string | null
  can_remove: boolean
  can_end: boolean
}

export interface RoleSummary {
  role_key: string
  label: string
  entries: number
  players: number
  current_holders: number
}

export interface PickPlayer {
  id: string
  name: string
  dob: string | null
}
