/** STAY in the Game, simple version (047). */

export interface StayPlayer {
  player_id: string
  name: string
  team_id: string
  team_name: string
  age_group: 'U16' | '16+' | null
  get_started: string | null
  checks: number
  first_total: number | null
  latest_total: number | null
  change: number | null
  band: 'low' | 'middle' | 'high' | null
  due: 'joining' | 'round' | null
}

export interface StaySettings {
  stay_lead_id: string | null
  statements: string[] | null
  answers: string[] | null
  intro: string | null
  copyright: string | null
  licensed: boolean
  low_max: number
  high_min: number
  round_label: string | null
  round_until: string | null
  answered: number
}

export interface StaySummary {
  players: number
  with_check: number
  with_two: number
  avg_first: number | null
  avg_latest: number | null
  up_3_plus: number
  low_now: number
}

export interface FamilyWemwbs {
  player_id: string
  first_name: string
  preferred_name: string | null
  due: 'joining' | 'round'
  round_label: string | null
  statements: string[]
  answers: string[]
  intro: string | null
  copyright: string
}
