'use client'

import Link from 'next/link'
import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { ChevronRight, Loader2, Plus } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { untyped } from '@/lib/checkin/db'
import { useToast } from '@/components/ui/toast'
import { Switch } from '@/components/ui/switch'
import { shortDate } from '@/lib/points'
import type { ChallengeOverview, ChallengeWaiting } from '@/lib/challenges'

type Draft = { team: string; title: string; howTo: string; demo: string; points: string; starts: string; ends: string; active: boolean }
const CLUB = 'club'
const field = 'h-11 w-full rounded-xl border border-[#DADADA] bg-white px-3 text-base text-fp-ink'

export function ChallengesAdmin({
  challenges,
  waiting,
  teams,
  isAdmin,
}: {
  challenges: ChallengeOverview[]
  waiting: ChallengeWaiting[]
  teams: { id: string; name: string }[]
  isAdmin: boolean
}) {
  const db = useMemo(() => untyped(createClient()), [])
  const router = useRouter()
  const toast = useToast()
  const [tab, setTab] = useState<'waiting' | 'challenges'>(waiting.length > 0 ? 'waiting' : 'challenges')
  const [busy, setBusy] = useState<string | null>(null)
  const [editing, setEditing] = useState<string | 'new' | null>(null)
  const blank: Draft = { team: teams[0]?.id || (isAdmin ? CLUB : ''), title: '', howTo: '', demo: '', points: '15', starts: '', ends: '', active: true }
  const [draft, setDraft] = useState<Draft>(blank)
  const canAdd = isAdmin || teams.length > 0

  async function seen(w: ChallengeWaiting) {
    const key = `${w.challenge_id}:${w.player_id}`
    setBusy(key)
    const { error } = await db.rpc('check_challenge', { p_challenge_id: w.challenge_id, p_player_id: w.player_id, p_checked: true })
    setBusy(null)
    if (error) return toast.error(/not allowed/.test(error.message) ? "You can't check players on that team." : "Couldn't save. Try again.")
    toast.success(`${w.first_name} gets ${w.points} points`)
    router.refresh()
  }

  async function save() {
    setBusy('save')
    const { error } = await db.rpc('save_challenge', {
      p_team_id: draft.team === CLUB ? null : draft.team,
      p_title: draft.title,
      p_how_to: draft.howTo,
      p_demo_url: draft.demo,
      p_points: Number(draft.points),
      p_starts_on: draft.starts || null,
      p_ends_on: draft.ends || null,
      p_active: draft.active,
      p_challenge_id: editing === 'new' ? null : editing,
    })
    setBusy(null)
    if (error) {
      return toast.error(
        /demo_url/.test(error.message)
          ? 'The video link must start with https://'
          : /not allowed/.test(error.message)
            ? "You can't set challenges for that team."
            : /check constraint/.test(error.message)
              ? 'Check the name, points (0 to 500) and dates.'
              : "Couldn't save. Try again."
      )
    }
    toast.success('Challenge saved')
    setEditing(null)
    router.refresh()
  }

  const form = (
    <section className="space-y-3 rounded-card bg-card p-4">
      <h2 className="text-[17px] font-bold text-fp-ink">{editing === 'new' ? 'New challenge' : 'Change challenge'}</h2>
      <label className="block space-y-1">
        <span className="block text-[13px] font-semibold text-fp-ink-2">For</span>
        <select value={draft.team} onChange={(e) => setDraft({ ...draft, team: e.target.value })} className={field}>
          {isAdmin && <option value={CLUB}>Whole club</option>}
          {teams.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
      </label>
      <label className="block space-y-1">
        <span className="block text-[13px] font-semibold text-fp-ink-2">Challenge</span>
        <input value={draft.title} maxLength={80} onChange={(e) => setDraft({ ...draft, title: e.target.value })} placeholder="e.g. 20 keepy-uppies" className={field} />
      </label>
      <label className="block space-y-1">
        <span className="block text-[13px] font-semibold text-fp-ink-2">How to do it (optional)</span>
        <textarea
          value={draft.howTo}
          maxLength={600}
          rows={3}
          onChange={(e) => setDraft({ ...draft, howTo: e.target.value })}
          placeholder="e.g. Use both feet. The ball can't touch the ground."
          className="w-full rounded-xl border border-[#DADADA] bg-white px-3 py-2 text-base text-fp-ink"
        />
      </label>
      <label className="block space-y-1">
        <span className="block text-[13px] font-semibold text-fp-ink-2">Video showing how (optional link)</span>
        <input value={draft.demo} type="url" inputMode="url" maxLength={300} onChange={(e) => setDraft({ ...draft, demo: e.target.value })} placeholder="https://youtube.com/..." className={field} />
      </label>
      <div className="grid grid-cols-3 gap-3">
        <label className="block space-y-1">
          <span className="block text-[13px] font-semibold text-fp-ink-2">Points</span>
          <input type="number" inputMode="numeric" min={0} max={500} value={draft.points} onChange={(e) => setDraft({ ...draft, points: e.target.value })} className={field} />
        </label>
        <label className="block space-y-1">
          <span className="block text-[13px] font-semibold text-fp-ink-2">Starts</span>
          <input type="date" value={draft.starts} onChange={(e) => setDraft({ ...draft, starts: e.target.value })} className={field} />
        </label>
        <label className="block space-y-1">
          <span className="block text-[13px] font-semibold text-fp-ink-2">Ends (optional)</span>
          <input type="date" value={draft.ends} onChange={(e) => setDraft({ ...draft, ends: e.target.value })} className={field} />
        </label>
      </div>
      <label className="flex items-center justify-between gap-3">
        <span className="text-[15px] font-semibold text-fp-ink">Families can see it</span>
        <Switch checked={draft.active} onCheckedChange={(v) => setDraft({ ...draft, active: v })} aria-label="Families can see it" />
      </label>
      <div className="flex gap-2">
        <button
          type="button"
          disabled={busy === 'save' || !draft.title.trim() || draft.points === ''}
          onClick={save}
          className="flex h-12 flex-1 items-center justify-center gap-1.5 rounded-xl bg-primary text-base font-bold text-white disabled:opacity-40"
        >
          {busy === 'save' && <Loader2 className="h-4 w-4 animate-spin" />} Save challenge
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
        {(['waiting', 'challenges'] as const).map((t) => (
          <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={`h-10 flex-1 rounded-lg text-sm font-bold ${tab === t ? 'bg-white text-fp-ink shadow-sm' : 'text-fp-ink-2'}`}>
            {t === 'waiting' ? `Waiting to show${waiting.length ? ` · ${waiting.length}` : ''}` : 'Challenges'}
          </button>
        ))}
      </div>

      {tab === 'waiting' &&
        (waiting.length === 0 ? (
          <p className="rounded-card bg-card px-4 py-4 text-sm text-fp-ink-2">Nobody on your teams is waiting to show you a challenge.</p>
        ) : (
          <ul className="rounded-card bg-card">
            {waiting.map((w) => {
              const key = `${w.challenge_id}:${w.player_id}`
              return (
                <li key={key} className="flex min-h-[64px] items-center gap-3 border-b border-[#EDEDED] px-4 py-2 last:border-b-0">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-semibold text-fp-ink">
                      {w.first_name} {w.last_name}
                    </span>
                    <span className="block truncate text-[13px] text-fp-ink-2">
                      {w.title} · {w.team_name}
                    </span>
                  </span>
                  <button
                    type="button"
                    disabled={!!busy}
                    onClick={() => seen(w)}
                    className="flex h-11 shrink-0 items-center gap-1.5 rounded-xl bg-primary px-4 text-sm font-bold text-white disabled:opacity-40"
                  >
                    {busy === key && <Loader2 className="h-4 w-4 animate-spin" />} Seen it · +{w.points}
                  </button>
                </li>
              )
            })}
          </ul>
        ))}

      {tab === 'challenges' && (
        <>
          {editing === 'new'
            ? form
            : canAdd && (
                <button
                  type="button"
                  onClick={() => {
                    setDraft(blank)
                    setEditing('new')
                  }}
                  className="flex h-12 w-full items-center justify-center gap-1.5 rounded-xl bg-primary text-base font-bold text-white"
                >
                  <Plus className="h-5 w-5" /> New challenge
                </button>
              )}
          {challenges.length === 0 && editing !== 'new' && <p className="rounded-card bg-card px-4 py-4 text-sm text-fp-ink-2">No challenges yet.</p>}
          {challenges.map((c) =>
            editing === c.id ? (
              <div key={c.id}>{form}</div>
            ) : (
              <article key={c.id} className={`rounded-card bg-card ${c.is_open ? '' : 'opacity-60'}`}>
                <Link href={`/challenges/${c.id}`} className="flex items-center gap-3 p-4">
                  <span className="min-w-0 flex-1">
                    <span className="block text-[17px] font-bold text-fp-ink">{c.title}</span>
                    <span className="block text-[13px] text-fp-ink-2">
                      {c.team_name || 'Whole club'} · {c.points} points
                      {c.ends_on && ` · until ${shortDate(c.ends_on)}`}
                      {!c.active && ' · hidden'}
                      {c.active && !c.is_open && ' · not open'}
                    </span>
                    <span className="block text-[13px] text-fp-ink-2">
                      {c.checked} done{c.waiting > 0 && ` · ${c.waiting} waiting to show`}
                    </span>
                  </span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-fp-ink-3" />
                </Link>
                {c.can_change && (
                  <div className="border-t border-[#EDEDED] px-4 py-2">
                    <button
                      type="button"
                      onClick={() => {
                        setDraft({
                          team: c.team_id || CLUB,
                          title: c.title,
                          howTo: c.how_to || '',
                          demo: c.demo_url || '',
                          points: String(c.points),
                          starts: c.starts_on,
                          ends: c.ends_on || '',
                          active: c.active,
                        })
                        setEditing(c.id)
                      }}
                      className="min-h-[44px] text-sm font-semibold text-primary"
                    >
                      Change
                    </button>
                  </div>
                )}
              </article>
            )
          )}
        </>
      )}
    </div>
  )
}
