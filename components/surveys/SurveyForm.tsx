'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2 } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { untyped } from '@/lib/checkin/db'
import { useToast } from '@/components/ui/toast'
import type { SurveyQuestion } from '@/lib/surveys'

type Answer = number | boolean | string
const scaleWords = ['Not at all', '', '', '', 'Very much']

export function SurveyForm({ surveyId, playerId, asParent, questions }: { surveyId: string; playerId: string; asParent: boolean; questions: SurveyQuestion[] }) {
  const db = useMemo(() => untyped(createClient()), [])
  const router = useRouter()
  const toast = useToast()
  const [answers, setAnswers] = useState<Record<string, Answer>>({})
  const [sending, setSending] = useState(false)

  const missing = questions.filter((q) => q.required && (answers[q.id!] === undefined || (q.qtype === 'text' && !String(answers[q.id!]).trim())))

  async function send() {
    setSending(true)
    const { error } = await db.rpc('submit_survey', { p_survey_id: surveyId, p_player_id: playerId, p_answers: answers })
    setSending(false)
    if (error) {
      return toast.error(/already answered/.test(error.message) ? 'This survey has already been answered.' : /isn't open/.test(error.message) ? 'This survey has closed.' : /please answer|pick/.test(error.message) ? 'Please answer every question marked with a star.' : "Couldn't send. Try again.")
    }
    toast.success('Thank you!')
    router.push('/family')
    router.refresh()
  }

  return (
    <div className="space-y-3">
      {asParent && <p className="text-[13px] text-fp-ink-3">Please answer this one yourself, as a parent.</p>}
      {questions.map((q, i) => {
        const a = answers[q.id!]
        return (
          <section key={q.id} className="space-y-3 rounded-card bg-card p-4">
            <p className="text-[16px] font-bold text-fp-ink">
              {i + 1}. {q.prompt}
              {q.required && <span className="text-primary"> *</span>}
            </p>
            {q.qtype === 'scale' && (
              <div>
                <div className="grid grid-cols-5 gap-2">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button
                      key={n}
                      type="button"
                      aria-pressed={a === n}
                      onClick={() => setAnswers({ ...answers, [q.id!]: n })}
                      className={`h-12 rounded-xl font-display text-2xl ${a === n ? 'bg-primary text-white' : 'border border-[#DADADA] bg-white text-fp-ink'}`}
                    >
                      {n}
                    </button>
                  ))}
                </div>
                <div className="mt-1 flex justify-between text-[12px] text-fp-ink-3">
                  <span>{scaleWords[0]}</span>
                  <span>{scaleWords[4]}</span>
                </div>
              </div>
            )}
            {q.qtype === 'yesno' && (
              <div className="grid grid-cols-2 gap-2">
                {[
                  [true, 'Yes'],
                  [false, 'No'],
                ].map(([v, label]) => (
                  <button
                    key={String(label)}
                    type="button"
                    aria-pressed={a === v}
                    onClick={() => setAnswers({ ...answers, [q.id!]: v as boolean })}
                    className={`h-12 rounded-xl text-base font-bold ${a === v ? 'bg-primary text-white' : 'border border-[#DADADA] bg-white text-fp-ink'}`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
            {q.qtype === 'text' && (
              <textarea
                value={typeof a === 'string' ? a : ''}
                maxLength={1000}
                rows={3}
                onChange={(e) => setAnswers({ ...answers, [q.id!]: e.target.value })}
                className="w-full rounded-xl border border-[#DADADA] bg-white px-3 py-2 text-base text-fp-ink"
              />
            )}
          </section>
        )
      })}
      <button type="button" disabled={sending || missing.length > 0} onClick={send} className="flex h-12 w-full items-center justify-center gap-1.5 rounded-xl bg-primary text-base font-bold text-white disabled:opacity-40">
        {sending && <Loader2 className="h-4 w-4 animate-spin" />} Send answers
      </button>
      {missing.length > 0 && <p className="text-center text-[13px] text-fp-ink-3">{missing.length} more to answer</p>}
    </div>
  )
}
