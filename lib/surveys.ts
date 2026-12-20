/** Pre/post surveys (040). Admins build them; under-13s are answered by a parent, 13+ by the player. */

export type QuestionType = 'scale' | 'yesno' | 'text'

export interface SurveyQuestion {
  id?: string
  prompt: string
  qtype: QuestionType
  required: boolean
}

export interface SurveyOverview {
  id: string
  title: string
  intro: string | null
  kind: 'pre' | 'post' | 'other'
  team_id: string | null
  team_name: string | null
  opens_on: string | null
  closes_on: string | null
  status: 'draft' | 'open' | 'closed'
  question_count: number
  responses: number
  reach: number
  created_at: string
}

export interface FamilySurvey {
  survey_id: string
  title: string
  intro: string | null
  closes_on: string | null
  player_id: string
  first_name: string
  preferred_name: string | null
  answer_as: 'parent' | 'player'
  answered: boolean
  question_count: number
}

export interface SurveyResults {
  responses: number
  by_parent: number
  by_player: number
  questions: {
    id: string
    position: number
    prompt: string
    qtype: QuestionType
    answered: number
    average: number | null
    counts: number[] | null
    yes: number
    no: number
    texts: string[] | null
  }[]
}

export const kindLabel = { pre: 'Pre (start)', post: 'Post (end)', other: 'Other' } as const
export const typeLabel: Record<QuestionType, string> = { scale: '1 to 5', yesno: 'Yes / no', text: 'Short answer' }
export const statusLabel = { draft: 'Draft', open: 'Open', closed: 'Closed' } as const
