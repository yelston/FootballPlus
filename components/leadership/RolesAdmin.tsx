'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2 } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { untyped } from '@/lib/checkin/db'
import { useToast } from '@/components/ui/toast'
import { Switch } from '@/components/ui/switch'
import type { LeadershipRole, RoleSummary } from '@/lib/leadership'

const field = 'h-11 w-full rounded-xl border border-[#DADADA] bg-white px-3 text-base text-fp-ink'

type Draft = { key: string | null; label: string; description: string; ongoing: boolean; needs_buddy: boolean; points: string; active: boolean }
const blank: Draft = { key: null, label: '', description: '', ongoing: false, needs_buddy: false, points: '10', active: true }

/** Admin: the pathway in numbers (last 12 months) and the list of roles. */
export function RolesAdmin({ roles, summary }: { roles: LeadershipRole[]; summary: RoleSummary[] }) {
  const db = useMemo(() => untyped(createClient()), [])
  const router = useRouter()
  const toast = useToast()
  const [draft, setDraft] = useState<Draft | null>(null)
  const [busy, setBusy] = useState(false)

  async function save() {
    if (!draft) return
    setBusy(true)
    const { error } = await db.rpc('save_leadership_role', {
      p_key: draft.key,
      p_label: draft.label,
      p_description: draft.description,
      p_ongoing: draft.ongoing,
      p_needs_buddy: draft.needs_buddy,
      p_points: Number(draft.points) || 0,
      p_active: draft.active,
    })
    setBusy(false)
    if (error) return toast.error("Couldn't save the role. Points must be 0 to 500.")
    toast.success('Saved.')
    setDraft(null)
    router.refresh()
  }

  return (
    <section className="space-y-3">
      <h2 className="px-1 text-xs font-semibold uppercase tracking-wide text-fp-ink-3">For admins · last 12 months</h2>
      <div className="overflow-hidden rounded-card bg-card">
        <table className="w-full text-left text-sm">
          <thead className="text-[12px] uppercase tracking-wide text-fp-ink-3">
            <tr>
              <th className="px-4 py-2 font-semibold">Role</th>
              <th className="px-2 py-2 text-right font-semibold">Times</th>
              <th className="px-2 py-2 text-right font-semibold">Players</th>
              <th className="px-4 py-2 text-right font-semibold">Now</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-fp-line">
            {summary.map((s) => (
              <tr key={s.role_key}>
                <td className="px-4 py-2 font-semibold text-fp-ink">{s.label}</td>
                <td className="px-2 py-2 text-right text-fp-ink">{s.entries}</td>
                <td className="px-2 py-2 text-right text-fp-ink">{s.players}</td>
                <td className="px-4 py-2 text-right text-fp-ink">{s.current_holders || ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h2 className="px-1 pt-2 text-xs font-semibold uppercase tracking-wide text-fp-ink-3">Roles</h2>
      <ul className="divide-y divide-fp-line overflow-hidden rounded-card bg-card">
        {roles.map((r) => (
          <li key={r.key}>
            <button
              type="button"
              onClick={() => setDraft({ key: r.key, label: r.label, description: r.description || '', ongoing: r.ongoing, needs_buddy: r.needs_buddy, points: String(r.points), active: r.active })}
              className={`flex min-h-[56px] w-full items-center gap-3 px-4 py-2 text-left ${r.active ? '' : 'opacity-50'}`}
            >
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[15px] font-semibold text-fp-ink">{r.label}</span>
                <span className="block truncate text-[13px] text-fp-ink-2">
                  {[r.ongoing ? 'Ongoing' : 'One day', r.needs_buddy ? 'with a younger player' : null, r.active ? null : 'Switched off'].filter(Boolean).join(' · ')}
                </span>
              </span>
              <span className="text-sm font-semibold text-fp-ink">+{r.points}</span>
            </button>
          </li>
        ))}
      </ul>
      {!draft && (
        <button type="button" onClick={() => setDraft(blank)} className="h-11 w-full rounded-xl border border-[#DADADA] bg-white text-sm font-semibold text-fp-ink">
          Add a role
        </button>
      )}
      {draft && (
        <div className="space-y-3 rounded-card bg-card p-4">
          <p className="text-[15px] font-bold text-fp-ink">{draft.key ? 'Change role' : 'New role'}</p>
          <input value={draft.label} maxLength={40} onChange={(e) => setDraft({ ...draft, label: e.target.value })} placeholder="Name, e.g. Kit captain" className={field} />
          <input value={draft.description} maxLength={200} onChange={(e) => setDraft({ ...draft, description: e.target.value })} placeholder="What it means (optional)" className={field} />
          <label className="flex items-center justify-between gap-3">
            <span className="text-[15px] text-fp-ink">Held for a while (until a coach ends it)</span>
            <Switch checked={draft.ongoing} onCheckedChange={(v) => setDraft({ ...draft, ongoing: v })} />
          </label>
          <label className="flex items-center justify-between gap-3">
            <span className="text-[15px] text-fp-ink">Looks after a younger player</span>
            <Switch checked={draft.needs_buddy} onCheckedChange={(v) => setDraft({ ...draft, needs_buddy: v })} />
          </label>
          <label className="flex items-center justify-between gap-3">
            <span className="text-[15px] text-fp-ink">Coaches can give it</span>
            <Switch checked={draft.active} onCheckedChange={(v) => setDraft({ ...draft, active: v })} />
          </label>
          <label className="flex items-center justify-between gap-3">
            <span className="text-[15px] text-fp-ink">Points</span>
            <input type="number" inputMode="numeric" min={0} max={500} value={draft.points} onChange={(e) => setDraft({ ...draft, points: e.target.value })} className="h-11 w-24 rounded-xl border border-[#DADADA] bg-white px-3 text-right text-base" />
          </label>
          <div className="flex gap-2">
            <button type="button" disabled={busy || !draft.label.trim()} onClick={save} className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-primary text-sm font-bold text-white disabled:opacity-40">
              {busy && <Loader2 className="h-4 w-4 animate-spin" />} Save role
            </button>
            <button type="button" onClick={() => setDraft(null)} className="h-11 rounded-xl border border-[#DADADA] bg-white px-4 text-sm font-semibold text-fp-ink">
              Cancel
            </button>
          </div>
        </div>
      )}
    </section>
  )
}
