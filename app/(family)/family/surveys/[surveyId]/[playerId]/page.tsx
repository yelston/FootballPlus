import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ChevronLeft } from 'lucide-react'
import { getFamily } from '@/lib/family'
import { createClient } from '@/lib/supabase/server'
import { untyped } from '@/lib/checkin/db'
import { SurveyForm } from '@/components/surveys/SurveyForm'
import type { FamilySurvey, SurveyQuestion } from '@/lib/surveys'

/** Answer one survey about one child. */
export default async function FamilySurveyPage({ params }: { params: { surveyId: string; playerId: string } }) {
  const { players } = await getFamily()
  if (!players.some((p) => p.player_id === params.playerId)) notFound()
  const db = untyped(createClient())
  const [{ data: list }, { data: questions }] = await Promise.all([
    db.rpc('family_surveys'),
    db.rpc('survey_questions_for', { p_survey_id: params.surveyId, p_player_id: params.playerId }),
  ])
  const s = ((list || []) as FamilySurvey[]).find((x) => x.survey_id === params.surveyId && x.player_id === params.playerId)
  if (!s) notFound()
  const name = s.preferred_name || s.first_name
  return (
    <div className="space-y-4">
      <Link href="/family" className="inline-flex items-center gap-1 text-sm font-semibold text-fp-ink-2">
        <ChevronLeft className="h-4 w-4" /> Home
      </Link>
      <div>
        <p className="text-[13px] font-bold uppercase tracking-wide text-primary">{s.answer_as === 'parent' ? `For a parent, about ${name}` : `For ${name}`}</p>
        <h1 className="font-display text-4xl text-fp-ink">{s.title}</h1>
        {s.intro && <p className="mt-1 whitespace-pre-line text-[15px] text-fp-ink-2">{s.intro}</p>}
      </div>
      {s.answered ? (
        <p className="rounded-card bg-status-present-bg px-4 py-4 text-[15px] font-semibold text-status-present">Thanks! This one is done.</p>
      ) : (
        <SurveyForm surveyId={s.survey_id} playerId={s.player_id} asParent={s.answer_as === 'parent'} questions={(questions || []).map((q: SurveyQuestion & { pos: number }) => q)} />
      )}
    </div>
  )
}
