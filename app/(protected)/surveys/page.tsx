import Link from 'next/link'
import { redirect } from 'next/navigation'
import { ChevronRight, Plus } from 'lucide-react'
import { getCurrentUser } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { untyped } from '@/lib/checkin/db'
import { shortDate } from '@/lib/points'
import { kindLabel, statusLabel, type SurveyOverview } from '@/lib/surveys'

export const dynamic = 'force-dynamic'

/** Surveys (040): admins build pre/post surveys and see the results. */
export default async function SurveysPage() {
  const user = await getCurrentUser()
  if (!user) redirect('/login')
  if (user.role !== 'admin') redirect('/')
  const { data, error } = await untyped(createClient()).rpc('surveys_overview')
  if (error) {
    return (
      <div className="mx-auto max-w-xl rounded-card bg-card p-5">
        <p className="font-display text-2xl text-fp-ink">Surveys not set up</p>
        <p className="mt-1 text-sm text-fp-ink-2">Run database update 040 first.</p>
      </div>
    )
  }
  const surveys = (data || []) as SurveyOverview[]
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div>
        <h1 className="font-display text-4xl text-fp-ink md:text-5xl">Surveys</h1>
        <p className="mt-1 text-[15px] text-fp-ink-2">Families see open surveys on their home screen. A parent answers for under-13s; players 13 and over answer themselves.</p>
      </div>
      <Link href="/surveys/new" className="flex h-12 w-full items-center justify-center gap-1.5 rounded-xl bg-primary text-base font-bold text-white">
        <Plus className="h-5 w-5" /> New survey
      </Link>
      {surveys.length === 0 ? (
        <p className="rounded-card bg-card px-4 py-4 text-sm text-fp-ink-2">No surveys yet.</p>
      ) : (
        <ul className="rounded-card bg-card">
          {surveys.map((s) => (
            <li key={s.id} className="border-b border-[#EDEDED] last:border-b-0">
              <Link href={`/surveys/${s.id}`} className="flex min-h-[64px] items-center gap-3 px-4 py-3">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[16px] font-bold text-fp-ink">{s.title}</span>
                  <span className="block truncate text-[13px] text-fp-ink-2">
                    {statusLabel[s.status]} · {kindLabel[s.kind]} · {s.team_name || 'Whole club'}
                    {s.closes_on && ` · closes ${shortDate(s.closes_on)}`}
                  </span>
                </span>
                <span className="shrink-0 text-right">
                  <span className="block font-display text-2xl text-fp-ink">{s.responses}</span>
                  <span className="block text-[12px] text-fp-ink-3">of {s.reach}</span>
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-fp-ink-3" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
