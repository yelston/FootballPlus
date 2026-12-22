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

/* ---------- STAY extras (049) ---------- */

export interface StayWindow {
  id: string
  label: string
  starts_on: string
  match_days: string[]
  finals_on: string | null
  award_level: number
  votes_open: boolean
}

export interface StayAwardRow {
  player_id: string
  name: string
  team_name: string
  sessions: number
  attended: number
  needed: number
  roles: number
  reached: boolean
  award: boolean
}

export interface StayProgress {
  player_id: string
  first_name: string
  window_label: string
  finals_on: string | null
  sessions: number
  attended: number
  needed: number
  award_level: number
  roles: number
  reached: boolean
}

export const SHOUTOUT_REASONS: { key: string; label: string }[] = [
  { key: 'helped_teammate', label: 'Helped a teammate' },
  { key: 'checked_on_someone', label: 'Checked on someone' },
  { key: 'encouraged_others', label: 'Encouraged others' },
  { key: 'welcomed_new_player', label: 'Welcomed a new player' },
  { key: 'stayed_calm', label: 'Stayed calm after a mistake' },
  { key: 'fair_play', label: 'Fair play' },
]
export const shoutoutLabel = (k: string) => SHOUTOUT_REASONS.find((r) => r.key === k)?.label || k

export interface StayTeamPoints {
  window_id: string
  window_label: string
  team_id: string
  team_name: string
  total: number
  huddles: { points: number; days: { date: string; huddle: boolean; reflection: boolean }[] }
  weekly: { points: number; reached: number; fixed: boolean; players: { name: string; sessions: number }[] }
  surveys: { points: number; done: number; squad: number; todo: string[] }
  friends: { points: number; names: string[] }
  shoutouts: { id: string; name: string; reason: string; given_on: string; hidden: boolean }[]
}

export interface StayBallot {
  window_id: string
  window_label: string
  voter_id: string
  voter_name: string
  votes: Partial<Record<'best_buddy' | 'best_teammate', string>>
  players: { id: string; name: string; team: string }[]
}

export const VOTE_AWARDS: { key: 'best_buddy' | 'best_teammate'; label: string }[] = [
  { key: 'best_buddy', label: 'Best STAY buddy' },
  { key: 'best_teammate', label: 'Best teammate' },
]

export interface StayVoteTotal {
  award: 'best_buddy' | 'best_teammate'
  player_id: string
  name: string
  team_name: string | null
  votes: number
  captains: number
  voted: number
}

export interface StayImpact {
  players: number
  teams: number
  sessions_8w: number
  attendance_8w: number | null
  got_started: number
  open_followups: number
  with_check: number
  three_months: number
  up_3_after_3m: number
  roles: number
  shoutouts: number
}

export function shortDate(d: string) {
  return new Intl.DateTimeFormat('en-SG', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${d}T00:00:00Z`))
}
