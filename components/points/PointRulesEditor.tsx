'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2 } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { untyped } from '@/lib/checkin/db'
import { useToast } from '@/components/ui/toast'
import { Switch } from '@/components/ui/switch'
import type { PointRule } from '@/lib/points'

const hint: Record<string, string> = {
  check_in: 'Every check-in to a session, by QR or by a coach',
  on_time: 'Checked in before the session started',
  streak: 'Every time a player reaches the streak length in a row',
}

/** New values apply to points given from now on. Points already given stay as they were. */
export function PointRulesEditor({ rules, streakLength }: { rules: PointRule[]; streakLength: number }) {
  const db = useMemo(() => untyped(createClient()), [])
  const router = useRouter()
  const toast = useToast()
  const [draft, setDraft] = useState(rules)
  const [streak, setStreak] = useState(streakLength)
  const [saving, setSaving] = useState(false)
  const changed = draft.filter((d) => {
    const o = rules.find((r) => r.key === d.key)
    return o && (o.points !== d.points || o.active !== d.active)
  })
  const dirty = changed.length > 0 || streak !== streakLength

  async function save() {
    setSaving(true)
    const now = new Date().toISOString()
    const results = await Promise.all([
      ...changed.map((d) => db.from('point_rules').update({ points: d.points, active: d.active, updated_at: now }).eq('key', d.key)),
      ...(streak !== streakLength ? [db.from('app_settings').update({ streak_length: streak, updated_at: now }).eq('id', true)] : []),
    ])
    setSaving(false)
    if (results.some((r) => r.error)) return toast.error("Some changes didn't save. Check the numbers and try again.")
    toast.success('Point values saved')
    router.refresh()
  }

  const section = (kind: 'auto' | 'given', title: string, note: string) => (
    <section className="rounded-card bg-card">
      <div className="px-4 pt-4">
        <h2 className="text-[17px] font-bold text-fp-ink">{title}</h2>
        <p className="text-[13px] text-fp-ink-2">{note}</p>
      </div>
      <ul>
        {draft
          .filter((r) => r.kind === kind)
          .map((r) => (
            <li key={r.key} className="flex min-h-[64px] items-center gap-3 border-b border-[#EDEDED] px-4 py-2 last:border-b-0">
              <span className="min-w-0 flex-1">
                <span className={`block text-[15px] font-semibold ${r.active ? 'text-fp-ink' : 'text-fp-ink-3'}`}>{r.label}</span>
                {hint[r.key] && <span className="block text-[13px] text-fp-ink-2">{hint[r.key]}</span>}
              </span>
              <input
                type="number"
                inputMode="numeric"
                min={0}
                max={1000}
                aria-label={`${r.label} points`}
                value={r.points}
                onChange={(e) => setDraft(draft.map((d) => (d.key === r.key ? { ...d, points: Math.max(0, Math.min(1000, Number(e.target.value))) } : d)))}
                className="h-11 w-20 rounded-xl border border-[#DADADA] bg-white text-center text-base font-bold text-fp-ink"
              />
              <Switch
                aria-label={`${r.label} on`}
                checked={r.active}
                onCheckedChange={(v) => setDraft(draft.map((d) => (d.key === r.key ? { ...d, active: v } : d)))}
              />
            </li>
          ))}
      </ul>
    </section>
  )

  return (
    <div className="space-y-4">
      {section('auto', 'Automatic', 'Added by the app when players check in.')}
      <section className="flex items-center gap-3 rounded-card bg-card p-4">
        <span className="flex-1 text-[15px] font-semibold text-fp-ink">Streak length (sessions in a row)</span>
        <input
          type="number"
          inputMode="numeric"
          min={2}
          max={52}
          aria-label="Streak length"
          value={streak}
          onChange={(e) => setStreak(Math.max(2, Math.min(52, Number(e.target.value))))}
          className="h-11 w-20 rounded-xl border border-[#DADADA] bg-white text-center text-base font-bold text-fp-ink"
        />
      </section>
      {section('given', 'Given by coaches', 'Each one once per player a day.')}
      <p className="px-1 text-[13px] text-fp-ink-2">New values count from now on. Points already given don&apos;t change.</p>
      <button
        type="button"
        disabled={!dirty || saving}
        onClick={save}
        className="flex h-12 w-full items-center justify-center gap-1.5 rounded-xl bg-primary text-base font-bold text-white disabled:opacity-40"
      >
        {saving && <Loader2 className="h-4 w-4 animate-spin" />} Save
      </button>
    </div>
  )
}
