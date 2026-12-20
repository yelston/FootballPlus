'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2, Plus } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { untyped } from '@/lib/checkin/db'
import { useToast } from '@/components/ui/toast'
import { Switch } from '@/components/ui/switch'
import { fmt, requestLabel, shortDate, type Reward, type RewardRequest } from '@/lib/points'

type Draft = { title: string; description: string; sponsor: string; cost: string; stock: string; active: boolean }
const field = 'h-11 w-full rounded-xl border border-[#DADADA] bg-white px-3 text-base text-fp-ink'

export function RewardsAdmin({ requests, rewards, canManage }: { requests: RewardRequest[]; rewards: Reward[]; canManage: boolean }) {
  const db = useMemo(() => untyped(createClient()), [])
  const router = useRouter()
  const toast = useToast()
  const [tab, setTab] = useState<'requests' | 'catalogue'>('requests')
  const [busy, setBusy] = useState<string | null>(null)
  const [editing, setEditing] = useState<string | 'new' | null>(null)
  const [draft, setDraft] = useState<Draft>({ title: '', description: '', sponsor: '', cost: '500', stock: '', active: true })

  const open = requests.filter((r) => r.status === 'requested' || r.status === 'approved')
  const done = requests.filter((r) => !(r.status === 'requested' || r.status === 'approved')).slice(0, 30)

  async function move(r: RewardRequest, status: RewardRequest['status']) {
    setBusy(r.id + status)
    const { error } = await db.rpc('update_reward_request', { p_request_id: r.id, p_status: status })
    setBusy(null)
    if (error) return toast.error("Couldn't update. Refresh and try again.")
    toast.success(status === 'given' ? `${r.reward_title} handed to ${r.player_name}` : status === 'approved' ? 'Approved' : 'Declined, points given back')
    router.refresh()
  }

  async function save() {
    setBusy('save')
    const { error } = await db.rpc('save_reward', {
      p_title: draft.title,
      p_description: draft.description,
      p_sponsor: draft.sponsor,
      p_cost: Number(draft.cost),
      p_stock: draft.stock === '' ? null : Number(draft.stock),
      p_active: draft.active,
      p_reward_id: editing === 'new' ? null : editing,
    })
    setBusy(null)
    if (error) return toast.error(/at least 1/.test(error.message) ? 'Give it a name and a cost.' : "Couldn't save. Try again.")
    toast.success('Reward saved')
    setEditing(null)
    router.refresh()
  }

  const form = (
    <section className="space-y-3 rounded-card bg-card p-4">
      <h2 className="text-[17px] font-bold text-fp-ink">{editing === 'new' ? 'New reward' : 'Change reward'}</h2>
      <input value={draft.title} maxLength={80} onChange={(e) => setDraft({ ...draft, title: e.target.value })} placeholder="Reward, e.g. FAS match tickets" aria-label="Reward name" className={field} />
      <input value={draft.description} maxLength={300} onChange={(e) => setDraft({ ...draft, description: e.target.value })} placeholder="Details (optional)" aria-label="Details" className={field} />
      <input value={draft.sponsor} maxLength={80} onChange={(e) => setDraft({ ...draft, sponsor: e.target.value })} placeholder="Sponsor (optional)" aria-label="Sponsor" className={field} />
      <div className="grid grid-cols-2 gap-3">
        <label className="block space-y-1">
          <span className="block text-[13px] font-semibold text-fp-ink-2">Cost (points)</span>
          <input type="number" inputMode="numeric" min={1} value={draft.cost} onChange={(e) => setDraft({ ...draft, cost: e.target.value })} className={field} />
        </label>
        <label className="block space-y-1">
          <span className="block text-[13px] font-semibold text-fp-ink-2">How many (blank = no limit)</span>
          <input type="number" inputMode="numeric" min={0} value={draft.stock} onChange={(e) => setDraft({ ...draft, stock: e.target.value })} className={field} />
        </label>
      </div>
      <label className="flex items-center gap-3">
        <Switch checked={draft.active} onCheckedChange={(v) => setDraft({ ...draft, active: v })} aria-label="Families can see it" />
        <span className="text-[15px] font-semibold text-fp-ink">Families can see it</span>
      </label>
      <div className="flex gap-2">
        <button type="button" disabled={busy === 'save' || !draft.title.trim() || Number(draft.cost) < 1} onClick={save} className="flex h-12 flex-1 items-center justify-center gap-1.5 rounded-xl bg-primary text-base font-bold text-white disabled:opacity-40">
          {busy === 'save' && <Loader2 className="h-4 w-4 animate-spin" />} Save reward
        </button>
        <button type="button" onClick={() => setEditing(null)} className="h-12 rounded-xl border border-[#DADADA] bg-white px-4 text-sm font-semibold text-fp-ink">
          Cancel
        </button>
      </div>
    </section>
  )

  return (
    <div className="space-y-3">
      <div className="flex gap-1 rounded-xl bg-[#EDEDEB] p-1" role="tablist">
        {(['requests', 'catalogue'] as const).map((t) => (
          <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={`h-10 flex-1 rounded-lg text-sm font-bold ${tab === t ? 'bg-white text-fp-ink shadow-sm' : 'text-fp-ink-2'}`}>
            {t === 'requests' ? `Requests${open.length ? ` · ${open.length}` : ''}` : 'Catalogue'}
          </button>
        ))}
      </div>

      {tab === 'requests' && (
        <>
          {open.length === 0 && <p className="rounded-card bg-card px-4 py-4 text-sm text-fp-ink-2">No requests waiting.</p>}
          {open.length > 0 && (
            <ul className="rounded-card bg-card">
              {open.map((r) => (
                <li key={r.id} className="space-y-2 border-b border-[#EDEDED] px-4 py-3 last:border-b-0">
                  <div>
                    <p className="text-[15px] font-bold text-fp-ink">
                      {r.player_name} · {r.reward_title}
                    </p>
                    <p className="text-[13px] text-fp-ink-2">
                      {fmt(r.cost)} points · asked {shortDate(r.created_at.slice(0, 10))} · {requestLabel[r.status]}
                      {r.note && ` · "${r.note}"`}
                    </p>
                  </div>
                  {canManage && (
                    <div className="flex flex-wrap gap-2">
                      {r.status === 'requested' && (
                        <button type="button" disabled={!!busy} onClick={() => move(r, 'approved')} className="h-10 rounded-xl bg-fp-ink px-4 text-sm font-bold text-white disabled:opacity-40">
                          Approve
                        </button>
                      )}
                      <button type="button" disabled={!!busy} onClick={() => move(r, 'given')} className="h-10 rounded-xl bg-primary px-4 text-sm font-bold text-white disabled:opacity-40">
                        Handed over
                      </button>
                      {r.status === 'requested' && (
                        <button type="button" disabled={!!busy} onClick={() => move(r, 'declined')} className="h-10 rounded-xl border border-[#DADADA] px-4 text-sm font-semibold text-fp-ink disabled:opacity-40">
                          Decline
                        </button>
                      )}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
          {done.length > 0 && (
            <section className="space-y-2">
              <h2 className="px-1 text-xs font-semibold uppercase tracking-wide text-fp-ink-3">Recent</h2>
              <ul className="rounded-card bg-card">
                {done.map((r) => (
                  <li key={r.id} className="border-b border-[#EDEDED] px-4 py-2 last:border-b-0">
                    <p className="text-[15px] font-semibold text-fp-ink">
                      {r.player_name} · {r.reward_title}
                    </p>
                    <p className="text-[13px] text-fp-ink-2">{requestLabel[r.status]}</p>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}

      {tab === 'catalogue' && (
        <>
          {canManage &&
            (editing === 'new' ? (
              form
            ) : (
              <button
                type="button"
                onClick={() => {
                  setDraft({ title: '', description: '', sponsor: '', cost: '500', stock: '', active: true })
                  setEditing('new')
                }}
                className="flex h-12 w-full items-center justify-center gap-1.5 rounded-xl bg-primary text-base font-bold text-white"
              >
                <Plus className="h-5 w-5" /> New reward
              </button>
            ))}
          {rewards.length === 0 && editing !== 'new' && <p className="rounded-card bg-card px-4 py-4 text-sm text-fp-ink-2">No rewards yet.</p>}
          {rewards.map((r) =>
            editing === r.id ? (
              <div key={r.id}>{form}</div>
            ) : (
              <article key={r.id} className={`flex items-start gap-3 rounded-card bg-card p-4 ${r.active ? '' : 'opacity-60'}`}>
                <div className="min-w-0 flex-1">
                  <p className="text-[17px] font-bold text-fp-ink">{r.title}</p>
                  {r.description && <p className="text-[14px] text-fp-ink-2">{r.description}</p>}
                  <p className="text-[13px] text-fp-ink-3">
                    {r.stock === null ? 'No limit' : `${r.stock} left`}
                    {r.sponsor && ` · ${r.sponsor}`}
                    {!r.active && ' · Hidden from families'}
                  </p>
                  {canManage && (
                    <button
                      type="button"
                      onClick={() => {
                        setDraft({ title: r.title, description: r.description || '', sponsor: r.sponsor || '', cost: String(r.cost), stock: r.stock === null ? '' : String(r.stock), active: r.active })
                        setEditing(r.id)
                      }}
                      className="mt-1 text-sm font-semibold text-primary"
                    >
                      Change
                    </button>
                  )}
                </div>
                <span className="shrink-0 font-display text-2xl text-fp-ink">{fmt(r.cost)}</span>
              </article>
            )
          )}
        </>
      )}
    </div>
  )
}
