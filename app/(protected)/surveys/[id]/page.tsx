import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { ChevronLeft } from 'lucide-react'
import { getCurrentUser } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { untyped } from '@/lib/checkin/db'
import { SurveyDetail } from '@/components/surveys/SurveyDetail'
import type { SurveyOverview, SurveyQuestion, SurveyResults } from '@/lib/surveys'

export const dynamic = 'force-dynamic'

export default async function SurveyPage({ params }: { params: { id: string } }) {
  const user = await getCurrentUser()
  if (!user) redirect('/login')
  if (user.role !== 'admin') redirect('/')
  const db = untyped(createClient())
  const [{ data: list }, { data: questions }, { data: results }, { data: teams }] = await Promise.all([
    db.rpc('surveys_overview'),
    db.from('survey_questions').select('id, prompt, qtype, required').eq('survey_id', params.id).order('position'),
    db.rpc('survey_results', { p_survey_id: params.id }),
    db.from('teams').select('id, name').order('name'),
  ])
  const survey = ((list || []) as SurveyOverview[]).find((s) => s.id === params.id)
  if (!survey) notFound()
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <Link href="/surveys" className="inline-flex items-center gap-1 text-sm font-semibold text-fp-ink-2">
        <ChevronLeft className="h-4 w-4" /> Surveys
      </Link>
      <SurveyDetail
        survey={survey}
        questions={(questions || []) as SurveyQuestion[]}
        results={results as SurveyResults}
        teams={(teams || []) as { id: string; name: string }[]}
      />
    </div>
  )
}
