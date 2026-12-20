'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2 } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { untyped } from '@/lib/checkin/db'
import { useToast } from '@/components/ui/toast'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { shortDate } from '@/lib/points'
import { kindLabel, statusLabel, type SurveyOverview, type SurveyQuestion, type SurveyResults } from '@/lib/surveys'
import { SurveyBuilder } from './SurveyBuilder'

function Bar({ value, max, label, count }: { value: number; max: number; label: string; count: number }) {
  return (
    <div className="flex items-center gap-2 text-[13px]">
      <span className="w-8 shrink-0 font-semibold text-fp-ink-2">{label}</span>
      <span className="h-3 flex-1 overflow-hidden rounded-full bg-[#EDEDEB]">
        <span className="block h-full rounded-full bg-primary" style={{ width: `${max ? (value / max) * 100 : 0}%` }} />
      </span>
      <span className="w-8 shrink-0 text-right font-semibold text-fp-ink">{count}</span>
    </div>
  )
}

export function SurveyDetail({ survey, questions, results, teams }: { survey: SurveyOverview; questions: SurveyQuestion[]; results: SurveyResults; teams: { id: string; name: string }[] }) {
  const db = useMemo(() => untyped(createClient()), [])
  const router = useRouter()
  const toast = useToast()
  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [confirm, setConfirm] = useState<'open' | 'closed' | null>(null)

  async function setStatus(status: 'draft' | 'open' | 'closed') {
    setBusy(true)
    const { error } = await db.rpc('set_survey_status', { p_survey_id: survey.id, p_status: status })
    setBusy(false)
    setConfirm(null)
    if (error) return toast.error("Couldn't change it. Try again.")
    toast.success(status === 'open' ? 'Survey is open' : status === 'closed' ? 'Survey closed' : 'Back to draft')
    router.refresh()
  }

  if (editing) {
    return (
      <>
        <h1 className="font-display text-4xl text-fp-ink md:text-5xl">Change survey</h1>
        <SurveyBuilder survey={survey} questions={questions} teams={teams} locked={results.responses > 0} onDone={() => setEditing(false)} />
      </>
    )
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="font-display text-4xl text-fp-ink md:text-5xl">{survey.title}</h1>
        <p className="mt-1 text-[15px] text-fp-ink-2">
          {statusLabel[survey.status]} · {kindLabel[survey.kind]} · {survey.team_name || 'Whole club'}
          {survey.opens_on && ` · opens ${shortDate(survey.opens_on)}`}
          {survey.closes_on && ` · closes ${shortDate(survey.closes_on)}`}
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {survey.status !== 'open' && (
          <button type="button" disabled={busy} onClick={() => setConfirm('open')} className="flex h-11 items-center gap-1.5 rounded-xl bg-primary px-4 text-sm font-bold text-white disabled:opacity-40">
            {survey.status === 'closed' ? 'Reopen' : 'Open to families'}
          </button>
        )}
        {survey.status === 'open' && (
          <button type="button" disabled={busy} onClick={() => setConfirm('closed')} className="h-11 rounded-xl bg-fp-ink px-4 text-sm font-bold text-white disabled:opacity-40">
            Close survey
          </button>
        )}
        <button type="button" onClick={() => setEditing(true)} className="h-11 rounded-xl border border-[#DADADA] bg-white px-4 text-sm font-semibold text-fp-ink">
          Change
        </button>
        {survey.status === 'open' && results.responses === 0 && (
          <button type="button" disabled={busy} onClick={() => setStatus('draft')} className="h-11 px-2 text-sm font-semibold text-fp-ink-2 underline underline-offset-2">
            Back to draft
          </button>
        )}
      </div>

      <section className="grid grid-cols-3 gap-2">
        {[
          ['Answered', `${results.responses}/${survey.reach}`],
          ['By parents', String(results.by_parent)],
          ['By players', String(results.by_player)],
        ].map(([label, value]) => (
          <div key={label} className="rounded-card bg-card p-3">
            <p className="text-[12px] font-semibold text-fp-ink-3">{label}</p>
            <p className="font-display text-3xl text-fp-ink">{value}</p>
          </div>
        ))}
      </section>

      {results.questions.map((q) => (
        <section key={q.id} className="space-y-2 rounded-card bg-card p-4">
          <p className="text-[15px] font-bold text-fp-ink">
            {q.position}. {q.prompt}
          </p>
          {q.answered === 0 ? (
            <p className="text-sm text-fp-ink-3">No answers yet.</p>
          ) : q.qtype === 'scale' && q.counts ? (
            <>
              <p className="text-[13px] text-fp-ink-2">Average {Number(q.average).toFixed(1)} out of 5 · {q.answered} answers</p>
              {[5, 4, 3, 2, 1].map((n) => (
                <Bar key={n} label={String(n)} value={q.counts![n - 1]} max={Math.max(...q.counts!)} count={q.counts![n - 1]} />
              ))}
            </>
          ) : q.qtype === 'yesno' ? (
            <>
              <Bar label="Yes" value={q.yes} max={q.answered} count={q.yes} />
              <Bar label="No" value={q.no} max={q.answered} count={q.no} />
            </>
          ) : (
            <ul className="space-y-1.5">
              {(q.texts || []).map((t, i) => (
                <li key={i} className="rounded-lg bg-[#F7F7F5] px-3 py-2 text-[14px] text-fp-ink">
                  {t}
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}

      <ConfirmDialog
        open={!!confirm}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={confirm === 'open' ? 'Open this survey to families?' : 'Close this survey?'}
        description={confirm === 'open' ? 'Families on the chosen teams will see it on their home screen.' : "Families won't see it any more. The answers stay here."}
        confirmLabel={confirm === 'open' ? 'Open survey' : 'Close survey'}
        loading={busy}
        onConfirm={() => (confirm ? setStatus(confirm) : undefined)}
      />
    </div>
  )
}
