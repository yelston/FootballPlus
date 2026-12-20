'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2, Plus } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { untyped } from '@/lib/checkin/db'
import { useToast } from '@/components/ui/toast'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { GoalCard } from './GoalCard'
import type { TeamGoal } from '@/lib/points'

type Draft = { team: string; title: string; reward: string; target: string; ends: string }
const CLUB = 'club'
const field = 'h-11 w-full rounded-xl border border-[#DADADA] bg-white px-3 text-base text-fp-ink'

export function GoalsAdmin({ goals, teams, isAdmin }: { goals: TeamGoal[]; teams: { id: string; name: string }[]; isAdmin: boolean }) {
  const db = useMemo(() => untyped(createClient()), [])
  const router = useRouter()
  const toast = useToast()
  const blank: Draft = { team: teams[0]?.id || (isAdmin ? CLUB : ''), title: '', reward: '', target: '500', ends: '' }
  const [editing, setEditing] = useState<string | 'new' | null>(null)
  const [draft, setDraft] = useState<Draft>(blank)
  const [saving, setSaving] = useState(false)
  const [stopping, setStopping] = useState<TeamGoal | null>(null)
  const [showOld, setShowOld] = useState(false)
  const canAdd = isAdmin || teams.length > 0

  async function save() {
    setSaving(true)
    const { error } = await db.rpc('save_team_goal', {
      p_team_id: draft.team === CLUB ? null : draft.team,
      p_title: draft.title,
      p_reward: draft.reward,
      p_target: Number(draft.target),
      p_ends_on: draft.ends || null,
      p_goal_id: editing === 'new' ? null : editing,
    })
    setSaving(false)
    if (error) {
      return toast.error(
        /at least 10/.test(error.message) ? 'Give it a name and a target of at least 10 points.' : /not allowed/.test(error.message) ? "You can't set goals for that team." : "Couldn't save. Try again."
      )
    }
    toast.success('Goal saved')
    setEditing(null)
    router.refresh()
  }

  async function stop() {
    if (!stopping) return
    setSaving(true)
    const { error } = await db.rpc('cancel_team_goal', { p_goal_id: stopping.id })
    setSaving(false)
    setStopping(null)
    if (error) return toast.error("Couldn't stop the goal.")
    toast.success('Goal stopped')
    router.refresh()
  }

  const form = (
    <section className="space-y-3 rounded-card bg-card p-4">
      <h2 className="text-[17px] font-bold text-fp-ink">{editing === 'new' ? 'New team goal' : 'Change goal'}</h2>
      {editing === 'new' && (
        <label className="block space-y-1">
          <span className="block text-[13px] font-semibold text-fp-ink-2">Team</span>
          <select value={draft.team} onChange={(e) => setDraft({ ...draft, team: e.target.value })} className={field}>
            {isAdmin && <option value={CLUB}>Whole club</option>}
            {teams.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <label className="block space-y-1">
        <span className="block text-[13px] font-semibold text-fp-ink-2">Goal name</span>
        <input value={draft.title} maxLength={80} onChange={(e) => setDraft({ ...draft, title: e.target.value })} placeholder="e.g. New balls for the U8s" className={field} />
      </label>
      <label className="block space-y-1">
        <span className="block text-[13px] font-semibold text-fp-ink-2">What it unlocks (optional)</span>
        <input value={draft.reward} maxLength={200} onChange={(e) => setDraft({ ...draft, reward: e.target.value })} placeholder="e.g. 10 size-3 balls for the U8 squad" className={field} />
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className="block space-y-1">
          <span className="block text-[13px] font-semibold text-fp-ink-2">Target points</span>
          <input type="number" inputMode="numeric" min={10} value={draft.target} onChange={(e) => setDraft({ ...draft, target: e.target.value })} className={field} />
        </label>
        <label className="block space-y-1">
          <span className="block text-[13px] font-semibold text-fp-ink-2">End date (optional)</span>
          <input type="date" value={draft.ends} onChange={(e) => setDraft({ ...draft, ends: e.target.value })} className={field} />
        </label>
      </div>
      <div className="flex gap-2">
        <button
          type="button"
          disabled={saving || !draft.title.trim() || Number(draft.target) < 10}
          onClick={save}
          className="flex h-12 flex-1 items-center justify-center gap-1.5 rounded-xl bg-primary text-base font-bold text-white disabled:opacity-40"
        >
          {saving && <Loader2 className="h-4 w-4 animate-spin" />} Save goal
        </button>
        <button type="button" onClick={() => setEditing(null)} className="h-12 rounded-xl border border-[#DADADA] bg-white px-4 text-sm font-semibold text-fp-ink">
          Cancel
        </button>
      </div>
    </section>
  )

  const live = goals.filter((g) => g.status !== 'cancelled')
  const old = goals.filter((g) => g.status === 'cancelled')

  return (
    <div className="space-y-3">
      {editing === 'new' ? (
        form
      ) : (
        canAdd && (
          <button
            type="button"
            onClick={() => {
              setDraft(blank)
              setEditing('new')
            }}
            className="flex h-12 w-full items-center justify-center gap-1.5 rounded-xl bg-primary text-base font-bold text-white"
          >
            <Plus className="h-5 w-5" /> New team goal
          </button>
        )
      )}
      {live.length === 0 && editing !== 'new' && <p className="rounded-card bg-card px-5 py-4 text-sm text-fp-ink-2">No team goals yet.</p>}
      {[...live, ...(showOld ? old : [])].map((g) =>
        editing === g.id ? (
          <div key={g.id}>{form}</div>
        ) : (
          <GoalCard key={g.id} goal={g}>
            {g.can_change && g.status !== 'cancelled' && (
              <div className="flex gap-4 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setDraft({ team: g.team_id || CLUB, title: g.title, reward: g.reward || '', target: String(g.target_points), ends: g.ends_on || '' })
                    setEditing(g.id)
                  }}
                  className="text-sm font-semibold text-primary"
                >
                  Change
                </button>
                <button type="button" onClick={() => setStopping(g)} className="text-sm font-semibold text-fp-ink-2">
                  Stop goal
                </button>
              </div>
            )}
          </GoalCard>
        )
      )}
      {old.length > 0 && (
        <button type="button" onClick={() => setShowOld(!showOld)} className="text-sm font-semibold text-fp-ink-2 underline underline-offset-2">
          {showOld ? 'Hide stopped goals' : `Show ${old.length} stopped`}
        </button>
      )}
      <ConfirmDialog
        open={!!stopping}
        onOpenChange={(o) => !o && setStopping(null)}
        title="Stop this goal?"
        description="It stops counting and families won't see it. Players keep their points."
        confirmLabel="Stop goal"
        loading={saving}
        onConfirm={stop}
      />
    </div>
  )
}
