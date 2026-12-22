// Shared types and helpers for the league match-day tools (048). Safe for server and client.

export type Actor = 'admin' | 'referee' | 'home' | 'away'

export interface GamePlayer {
  id: string
  team_id: string
  name: string
  present: boolean
  fp: boolean
}

export interface GameCharacter {
  rated_team_id: string
  scorer: 'home_coach' | 'away_coach' | 'referee'
  respect: number
  fair_play: number
  encouraging: number
}

export interface Game {
  id: string
  age_group: string
  stage: 'pool' | 'placement' | 'division' | 'final'
  part: number | null
  division: number | null
  match_date: string
  kickoff: string
  pitch: number
  status: 'scheduled' | 'played' | 'cancelled'
  home_score: number | null
  away_score: number | null
  winner_team_id: string | null
  referee_name: string | null
  label: string | null
  me: Actor
  home: { id: string; name: string; club: string; potd: string | null }
  away: { id: string; name: string; club: string; potd: string | null }
  squads: GamePlayer[]
  character: GameCharacter[]
}

export const CHARACTER_QUESTIONS: { key: 'respect' | 'fair_play' | 'encouraging'; label: string }[] = [
  { key: 'respect', label: 'Respect for the referee and the other team' },
  { key: 'fair_play', label: 'Fair and safe play' },
  { key: 'encouraging', label: 'Encouraging, not shouting' },
]

export const SCORER_LABEL: Record<GameCharacter['scorer'], string> = {
  home_coach: 'Home coach',
  away_coach: 'Away coach',
  referee: 'Referee',
}

export function niceDate(d: string) {
  return new Intl.DateTimeFormat('en-SG', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(
    new Date(`${d}T00:00:00Z`)
  )
}

export function niceTime(t: string) {
  const [h, m] = t.split(':').map(Number)
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')}${h < 12 ? 'am' : 'pm'}`
}

export function stageLabel(g: { stage: Game['stage']; part: number | null; division: number | null; label?: string | null }) {
  if (g.stage === 'division') return `Part ${g.part === 2 ? 'II' : 'I'} · Division ${g.division}`
  if (g.stage === 'final') return g.label || 'Final'
  if (g.stage === 'placement') return 'Classification · placement'
  return 'Classification · pool'
}

/** Turn a database error into a short sentence for the person. */
export function leagueProblem(error: { message?: string } | null) {
  const msg = (error?.message || '').replace(/^.*?ERROR:\s*/, '').trim()
  if (!msg) return "Couldn't save. Try again."
  return msg.charAt(0).toUpperCase() + msg.slice(1)
}

export function todaySG() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Singapore' }).format(new Date())
}
