/** Home skill challenges (039). Practise at home, show the coach at training, get points. */

export type ChallengeStatus = 'not_done' | 'done_at_home' | 'checked'

export interface FamilyChallenge {
  id: string
  title: string
  how_to: string | null
  demo_url: string | null
  points: number
  ends_on: string | null
  team_name: string | null
  status: ChallengeStatus
  checked_at: string | null
}

export interface ChallengeOverview {
  id: string
  team_id: string | null
  team_name: string | null
  title: string
  how_to: string | null
  demo_url: string | null
  points: number
  starts_on: string
  ends_on: string | null
  active: boolean
  is_open: boolean
  waiting: number
  checked: number
  can_change: boolean
}

export interface ChallengeWaiting {
  challenge_id: string
  title: string
  points: number
  player_id: string
  first_name: string
  last_name: string
  team_name: string
  marked_at: string
}

export interface ChallengePlayer {
  player_id: string
  first_name: string
  last_name: string
  team_name: string
  status: ChallengeStatus
  can_check: boolean
}
