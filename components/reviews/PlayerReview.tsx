'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2, Pencil, Plus, Trash2 } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { untyped } from '@/lib/checkin/db'
import { useToast } from '@/components/ui/toast'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { todayInSingapore } from '@/lib/checkin/time'
import { niceDate, type ReviewEntry } from '@/lib/reviews'

const PARTS = [
  ['strengths', 'Strengths', 'What they do well, on and off the pitch'],
  ['development_focus', 'Development focus', 'The one or two things to work on next'],
  ['summary', 'Coach summary', 'Anything else: attitude, progress, things at home or school worth knowing'],
] as const

type Draft = { strengths: string; development_focus: string; summary: string; review_date: string }

/** Review form (new or edit) plus the player's past reviews, newest first. */
export function PlayerReview({ playerId, history, canReview }: { playerId: string; history: ReviewEntry[]; canReview: boolean }) {
  const db = useMemo(() => untyped(createClient()), [])
  const router = useRouter()
  const toast = useToast()
  const today = todayInSingapore()
  const blank: Draft = { strengths: '', development_focus: '', summary: '', review_date: today }
  const [editing, setEditing] = useState<string | 'new' | null>(canReview && history.length === 0 ? 'new' : null)
  const [draft, setDraft] = useState<Draft>(blank)
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState<ReviewEntry | null>(null)

  const empty = !draft.strengths.trim() && !draft.development_focus.trim() && !draft.summary.trim()

  function startNew() {
    // Start from the last review so the coach only changes what moved on.
    const last = history[0]
    setDraft({
      strengths: last?.strengths || '',
      development_focus: last?.development_focus || '',
      summary: '',
      review_date: today,
    })
    setEditing('new')
  }

  function startEdit(r: ReviewEntry) {
    setDraft({
      strengths: r.strengths || '',
      development_focus: r.development_focus || '',
      summary: r.summary || '',
      review_date: r.review_date,
    })
    setEditing(r.id)
  }

  async function save() {
    setSaving(true)
    const { error } = await db.rpc('save_player_review', {
      p_player_id: playerId,
      p_strengths: draft.strengths,
      p_development_focus: draft.development_focus,
      p_summary: draft.summary,
      p_review_date: draft.review_date,
      p_review_id: editing === 'new' ? null : editing,
    })
    setSaving(false)
    if (error) {
      const m = error.message || ''
      return toast.error(
        /last year/.test(m) ? 'Pick a date in the last year.' : /not allowed/.test(m) ? "You can't change this review." : "Couldn't save. Try again."
      )
    }
    toast.success('Review saved')
    setEditing(null)
    router.refresh()
  }

  async function remove() {
    if (!deleting) return
    setSaving(true)
    const { error } = await db.rpc('delete_player_review', { p_review_id: deleting.id })
    setSaving(false)
    setDeleting(null)
    if (error) return toast.error("Couldn't delete. Try again.")
    toast.success('Review deleted')
    router.refresh()
  }

  const form = (
    <section className="space-y-3 rounded-card bg-card p-5">
      <h2 className="text-[17px] font-bold text-fp-ink">{editing === 'new' ? 'New review' : 'Change review'}</h2>
      {PARTS.map(([k, label, hint]) => (
        <label key={k} className="block space-y-1">
          <span className="block text-[15px] font-bold text-fp-ink">{label}</span>
          <span className="block text-[13px] text-fp-ink-2">{hint}</span>
          <textarea
            value={draft[k]}
            onChange={(e) => setDraft({ ...draft, [k]: e.target.value })}
            rows={3}
            maxLength={2000}
            className="w-full rounded-xl border border-[#DADADA] bg-white px-3 py-2 text-base text-fp-ink"
          />
        </label>
      ))}
      <label className="block space-y-1">
        <span className="block text-[13px] font-semibold text-fp-ink-2">Review date</span>
        <input
          type="date"
          value={draft.review_date}
          max={today}
          onChange={(e) => setDraft({ ...draft, review_date: e.target.value })}
          className="h-11 rounded-xl border border-[#DADADA] bg-white px-3 text-base text-fp-ink"
        />
      </label>
      <div className="flex gap-2">
        <button
          type="button"
          disabled={saving || empty || !draft.review_date}
          onClick={save}
          className="flex h-12 flex-1 items-center justify-center gap-1.5 rounded-xl bg-primary text-base font-bold text-white disabled:opacity-40"
        >
          {saving && <Loader2 className="h-4 w-4 animate-spin" />} Save review
        </button>
        {(history.length > 0 || editing !== 'new') && (
          <button
            type="button"
            onClick={() => setEditing(null)}
            className="h-12 rounded-xl border border-[#DADADA] bg-white px-4 text-sm font-semibold text-fp-ink"
          >
            Cancel
          </button>
        )}
      </div>
    </section>
  )

  return (
    <>
      {editing === 'new' && form}
      {canReview && editing === null && (
        <button
          type="button"
          onClick={startNew}
          className="flex h-12 w-full items-center justify-center gap-1.5 rounded-xl bg-primary text-base font-bold text-white"
        >
          <Plus className="h-5 w-5" /> Write a review
        </button>
      )}
      {!canReview && history.length === 0 && (
        <p className="rounded-card bg-card px-5 py-4 text-sm text-fp-ink-2">No reviews yet. The player&apos;s coaches can write one.</p>
      )}
      {history.map((r) =>
        editing === r.id ? (
          <div key={r.id}>{form}</div>
        ) : (
          <article key={r.id} className="space-y-3 rounded-card bg-card p-5">
            <div className="flex items-start gap-2">
              <div className="flex-1">
                <p className="font-display text-2xl text-fp-ink">{niceDate(r.review_date)}</p>
                <p className="text-[13px] text-fp-ink-2">{r.reviewer_name ? `By ${r.reviewer_name}` : 'From the old player record'}</p>
              </div>
              {r.can_change && (
                <>
                  <button
                    type="button"
                    aria-label="Change review"
                    onClick={() => startEdit(r)}
                    className="flex h-10 w-10 items-center justify-center rounded-xl text-fp-ink-2 hover:bg-[#F4F4F2]"
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    aria-label="Delete review"
                    onClick={() => setDeleting(r)}
                    className="flex h-10 w-10 items-center justify-center rounded-xl text-fp-ink-2 hover:bg-[#F4F4F2]"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </>
              )}
            </div>
            {PARTS.map(([k, label]) =>
              r[k] ? (
                <div key={k}>
                  <p className="text-[12px] font-bold uppercase tracking-wide text-fp-ink-3">{label}</p>
                  <p className="whitespace-pre-line text-[15px] text-fp-ink">{r[k]}</p>
                </div>
              ) : null
            )}
          </article>
        )
      )}
      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title="Delete this review?"
        description={deleting ? `The review from ${niceDate(deleting.review_date)} will be removed.` : ''}
        confirmLabel="Delete review"
        loading={saving}
        onConfirm={remove}
      />
    </>
  )
}
