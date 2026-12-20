'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { ArrowDown, ArrowUp, Loader2, Plus, Trash2 } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { untyped } from '@/lib/checkin/db'
import { useToast } from '@/components/ui/toast'
import { Switch } from '@/components/ui/switch'
import { typeLabel, type QuestionType, type SurveyOverview, type SurveyQuestion } from '@/lib/surveys'

const CLUB = 'club'
const field = 'h-11 w-full rounded-xl border border-[#DADADA] bg-white px-3 text-base text-fp-ink'

export function SurveyBuilder({
  survey,
  questions: start,
  teams,
  locked,
  onDone,
}: {
  survey?: SurveyOverview
  questions?: SurveyQuestion[]
  teams: { id: string; name: string }[]
  /** Somebody has answered: questions can't change. */
  locked?: boolean
  onDone?: () => void
}) {
  const db = useMemo(() => untyped(createClient()), [])
  const router = useRouter()
  const toast = useToast()
  const [title, setTitle] = useState(survey?.title || '')
  const [intro, setIntro] = useState(survey?.intro || '')
  const [kind, setKind] = useState<SurveyOverview['kind']>(survey?.kind || 'pre')
  const [team, setTeam] = useState(survey?.team_id || CLUB)
  const [opens, setOpens] = useState(survey?.opens_on || '')
  const [closes, setCloses] = useState(survey?.closes_on || '')
  const [questions, setQuestions] = useState<SurveyQuestion[]>(start?.length ? start : [{ prompt: '', qtype: 'scale', required: true }])
  const [saving, setSaving] = useState(false)

  function change(i: number, q: Partial<SurveyQuestion>) {
    setQuestions(questions.map((x, j) => (j === i ? { ...x, ...q } : x)))
  }
  function move(i: number, by: number) {
    const next = [...questions]
    const [q] = next.splice(i, 1)
    next.splice(i + by, 0, q)
    setQuestions(next)
  }

  const ready = title.trim() && questions.length > 0 && questions.every((q) => q.prompt.trim())

  async function save() {
    setSaving(true)
    const { data, error } = await db.rpc('save_survey', {
      p_title: title,
      p_intro: intro,
      p_kind: kind,
      p_team_id: team === CLUB ? null : team,
      p_opens_on: opens || null,
      p_closes_on: closes || null,
      p_questions: questions.map((q) => ({ prompt: q.prompt.trim(), qtype: q.qtype, required: q.required })),
      p_survey_id: survey?.id || null,
    })
    setSaving(false)
    if (error) {
      return toast.error(/locked/.test(error.message) ? "Questions can't change once families have answered." : /check constraint/.test(error.message) ? 'Check the title and dates.' : "Couldn't save. Try again.")
    }
    toast.success('Survey saved')
    if (survey) {
      onDone?.()
      router.refresh()
    } else {
      router.push(`/surveys/${data as string}`)
    }
  }

  return (
    <div className="space-y-3">
      <section className="space-y-3 rounded-card bg-card p-4">
        <label className="block space-y-1">
          <span className="block text-[13px] font-semibold text-fp-ink-2">Title</span>
          <input value={title} maxLength={100} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Start of season 2027" className={field} />
        </label>
        <label className="block space-y-1">
          <span className="block text-[13px] font-semibold text-fp-ink-2">Note at the top (optional)</span>
          <textarea value={intro} maxLength={800} rows={2} onChange={(e) => setIntro(e.target.value)} placeholder="e.g. It takes 2 minutes. Thank you!" className="w-full rounded-xl border border-[#DADADA] bg-white px-3 py-2 text-base text-fp-ink" />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="block space-y-1">
            <span className="block text-[13px] font-semibold text-fp-ink-2">Type</span>
            <select value={kind} onChange={(e) => setKind(e.target.value as SurveyOverview['kind'])} className={field}>
              <option value="pre">Pre (start)</option>
              <option value="post">Post (end)</option>
              <option value="other">Other</option>
            </select>
          </label>
          <label className="block space-y-1">
            <span className="block text-[13px] font-semibold text-fp-ink-2">For</span>
            <select value={team} onChange={(e) => setTeam(e.target.value)} className={field}>
              <option value={CLUB}>Whole club</option>
              {teams.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>
          <label className="block space-y-1">
            <span className="block text-[13px] font-semibold text-fp-ink-2">Opens (optional)</span>
            <input type="date" value={opens} onChange={(e) => setOpens(e.target.value)} className={field} />
          </label>
          <label className="block space-y-1">
            <span className="block text-[13px] font-semibold text-fp-ink-2">Closes (optional)</span>
            <input type="date" value={closes} onChange={(e) => setCloses(e.target.value)} className={field} />
          </label>
        </div>
        <p className="text-[13px] text-fp-ink-3">Under-13s: a parent answers. 13 and over: the player answers.</p>
      </section>

      <h2 className="px-1 text-xs font-semibold uppercase tracking-wide text-fp-ink-3">Questions</h2>
      {locked && <p className="rounded-card bg-status-late-bg px-4 py-3 text-sm text-fp-ink">Families have answered, so the questions are locked. You can still change the title, note and dates.</p>}
      {questions.map((q, i) => (
        <section key={i} className="space-y-2 rounded-card bg-card p-4">
          <div className="flex items-center gap-2">
            <span className="font-display text-2xl text-fp-ink">{i + 1}</span>
            <span className="flex-1" />
            {!locked && (
              <>
                <button type="button" aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)} className="flex h-10 w-10 items-center justify-center rounded-lg text-fp-ink-2 disabled:opacity-30">
                  <ArrowUp className="h-4 w-4" />
                </button>
                <button type="button" aria-label="Move down" disabled={i === questions.length - 1} onClick={() => move(i, 1)} className="flex h-10 w-10 items-center justify-center rounded-lg text-fp-ink-2 disabled:opacity-30">
                  <ArrowDown className="h-4 w-4" />
                </button>
                <button type="button" aria-label="Remove question" disabled={questions.length === 1} onClick={() => setQuestions(questions.filter((_, j) => j !== i))} className="flex h-10 w-10 items-center justify-center rounded-lg text-fp-ink-2 disabled:opacity-30">
                  <Trash2 className="h-4 w-4" />
                </button>
              </>
            )}
          </div>
          <input value={q.prompt} disabled={locked} maxLength={300} onChange={(e) => change(i, { prompt: e.target.value })} placeholder="Question" className={`${field} disabled:bg-[#F7F7F5]`} />
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex gap-1 rounded-xl bg-[#EDEDEB] p-1">
              {(['scale', 'yesno', 'text'] as QuestionType[]).map((t) => (
                <button key={t} type="button" disabled={locked} onClick={() => change(i, { qtype: t })} className={`h-9 rounded-lg px-3 text-sm font-bold ${q.qtype === t ? 'bg-white text-fp-ink shadow-sm' : 'text-fp-ink-2'}`}>
                  {typeLabel[t]}
                </button>
              ))}
            </div>
            <label className="flex items-center gap-2 text-sm font-semibold text-fp-ink-2">
              <Switch checked={q.required} disabled={locked} onCheckedChange={(v) => change(i, { required: v })} aria-label="Must answer" /> Must answer
            </label>
          </div>
        </section>
      ))}
      {!locked && (
        <button type="button" onClick={() => setQuestions([...questions, { prompt: '', qtype: 'scale', required: true }])} className="flex h-12 w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-[#C9C9C9] text-sm font-bold text-fp-ink">
          <Plus className="h-4 w-4" /> Add question
        </button>
      )}
      <div className="flex gap-2">
        <button type="button" disabled={saving || !ready} onClick={save} className="flex h-12 flex-1 items-center justify-center gap-1.5 rounded-xl bg-primary text-base font-bold text-white disabled:opacity-40">
          {saving && <Loader2 className="h-4 w-4 animate-spin" />} Save survey
        </button>
        {onDone && (
          <button type="button" onClick={onDone} className="h-12 rounded-xl border border-[#DADADA] bg-white px-4 text-sm font-semibold text-fp-ink">
            Cancel
          </button>
        )}
      </div>
    </div>
  )
}
