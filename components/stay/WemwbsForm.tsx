'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2 } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { untyped } from '@/lib/checkin/db'
import { useToast } from '@/components/ui/toast'
import type { FamilyWemwbs } from '@/lib/stay'

/**
 * The licensed WEMWBS check. Statements, their order, the five answers and the copyright line come
 * straight from the admin's copy of FP's licence pack and are shown unchanged. No score is shown.
 */
export function WemwbsForm({ check, name }: { check: FamilyWemwbs; name: string }) {
  const db = useMemo(() => untyped(createClient()), [])
  const router = useRouter()
  const toast = useToast()
  const [answers, setAnswers] = useState<(number | null)[]>(Array(14).fill(null))
  const [busy, setBusy] = useState(false)
  const left = answers.filter((a) => a === null).length

  async function submit() {
    setBusy(true)
    const { error } = await db.rpc('submit_wemwbs', { p_player_id: check.player_id, p_answers: answers })
    setBusy(false)
    if (error) return toast.error(error.message.includes('not due') ? 'This check is already done.' : "Couldn't send. Try again.")
    toast.success(`Thanks ${name}. All done.`)
    router.push('/family')
    router.refresh()
  }

  return (
    <div className="space-y-4">
      {check.intro && <p className="whitespace-pre-line text-[15px] text-fp-ink">{check.intro}</p>}
      <ol className="space-y-3">
        {check.statements.map((s, i) => (
          <li key={i} className="rounded-card bg-card p-4">
            <p className="text-[15px] font-semibold text-fp-ink">{s}</p>
            <div className="mt-3 grid grid-cols-5 gap-1.5" role="radiogroup" aria-label={s}>
              {check.answers.map((a, j) => (
                <button
                  key={j}
                  type="button"
                  role="radio"
                  aria-checked={answers[i] === j + 1}
                  onClick={() => setAnswers(answers.map((x, k) => (k === i ? j + 1 : x)))}
                  className={`flex min-h-[64px] flex-col items-center justify-center rounded-xl border px-1 py-1.5 text-center text-[11px] font-semibold leading-tight ${
                    answers[i] === j + 1 ? 'border-fp-ink bg-fp-ink text-white' : 'border-[#DADADA] bg-white text-fp-ink'
                  }`}
                >
                  <span className="text-base font-bold">{j + 1}</span>
                  {a}
                </button>
              ))}
            </div>
          </li>
        ))}
      </ol>
      <button
        type="button"
        disabled={left > 0 || busy}
        onClick={submit}
        className="flex h-12 w-full items-center justify-center gap-1.5 rounded-xl bg-primary text-base font-bold text-white disabled:opacity-40"
      >
        {busy && <Loader2 className="h-4 w-4 animate-spin" />}
        {left > 0 ? `${left} to go` : 'Send'}
      </button>
      <p className="whitespace-pre-line text-[11px] leading-snug text-fp-ink-3">{check.copyright}</p>
    </div>
  )
}
