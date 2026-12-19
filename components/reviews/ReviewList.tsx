'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ChevronRight, Search } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { untyped } from '@/lib/checkin/db'
import { useToast } from '@/components/ui/toast'
import { niceDate, type ReviewStatusRow } from '@/lib/reviews'

/** Staff list: my teams first, then the rest. Each player shows their last review or "Due". */
export function ReviewList({ rows, months, isAdmin }: { rows: ReviewStatusRow[]; months: number; isAdmin: boolean }) {
  const db = useMemo(() => untyped(createClient()), [])
  const router = useRouter()
  const toast = useToast()
  const [q, setQ] = useState('')
  const [onlyDue, setOnlyDue] = useState(false)
  const [every, setEvery] = useState(months)
  const [saving, setSaving] = useState(false)

  const teams = useMemo(() => {
    const map = new Map<string, { id: string; name: string; mine: boolean; players: ReviewStatusRow[] }>()
    for (const r of rows) {
      const t = map.get(r.team_id) || { id: r.team_id, name: r.team_name, mine: false, players: [] }
      t.mine = t.mine || r.my_team
      t.players.push(r)
      map.set(r.team_id, t)
    }
    return Array.from(map.values()).sort((a, b) => Number(b.mine) - Number(a.mine) || a.name.localeCompare(b.name))
  }, [rows])

  const players = new Map(rows.map((r) => [r.player_id, r]))
  const total = players.size
  const upToDate = Array.from(players.values()).filter((r) => !r.due).length
  const mineDue = new Set(rows.filter((r) => r.my_team && r.due).map((r) => r.player_id)).size
  const needle = q.trim().toLowerCase()

  async function saveEvery() {
    setSaving(true)
    const { error } = await db.from('app_settings').update({ review_every_months: every, updated_at: new Date().toISOString() }).eq('id', true)
    setSaving(false)
    if (error) return toast.error("Couldn't save. Try again.")
    toast.success(`Reviews now due every ${every} months`)
    router.refresh()
  }

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div>
        <p className="text-[13px] font-semibold text-fp-ink-2">Coach reviews</p>
        <h1 className="font-display text-4xl text-fp-ink md:text-5xl">Reviews</h1>
        <p className="mt-1 text-[15px] text-fp-ink-2">
          {upToDate} of {total} players reviewed in the last {months} months
          {mineDue > 0 && (
            <>
              {' · '}
              <b className="text-primary">{mineDue} due on my teams</b>
            </>
          )}
        </p>
      </div>

      {isAdmin && (
        <section className="flex flex-wrap items-end gap-2 rounded-card bg-card p-4">
          <label className="space-y-1">
            <span className="block text-[13px] font-semibold text-fp-ink-2">A review is due every</span>
            <select
              value={every}
              onChange={(e) => setEvery(Number(e.target.value))}
              className="h-11 rounded-xl border border-[#DADADA] bg-white px-3 text-base text-fp-ink"
            >
              {[1, 2, 3, 4, 6, 9, 12, 18, 24].map((m) => (
                <option key={m} value={m}>
                  {m} {m === 1 ? 'month' : 'months'}
                </option>
              ))}
            </select>
          </label>
          {every !== months && (
            <button
              type="button"
              disabled={saving}
              onClick={saveEvery}
              className="h-11 rounded-xl bg-primary px-4 text-sm font-bold text-white disabled:opacity-60"
            >
              Save
            </button>
          )}
        </section>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <label className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-fp-ink-3" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Find a player"
            className="h-11 w-full rounded-xl border border-[#DADADA] bg-white pl-9 pr-3 text-base text-fp-ink"
          />
        </label>
        <button
          type="button"
          onClick={() => setOnlyDue(!onlyDue)}
          aria-pressed={onlyDue}
          className={`h-11 rounded-full px-4 text-sm font-bold ${onlyDue ? 'bg-fp-ink text-white' : 'bg-card text-fp-ink-2'}`}
        >
          Due only
        </button>
      </div>

      {teams.map((t) => {
        const list = t.players
          .filter((p) => !onlyDue || p.due)
          .filter((p) => !needle || `${p.first_name} ${p.last_name}`.toLowerCase().includes(needle))
          .sort((a, b) => Number(b.due) - Number(a.due) || a.first_name.localeCompare(b.first_name))
        if (list.length === 0) return null
        const due = t.players.filter((p) => p.due).length
        return (
          <section key={t.id} className="space-y-2">
            <h2 className="flex items-baseline gap-2 px-1">
              <span className="font-display text-2xl text-fp-ink">{t.name}</span>
              {t.mine && <span className="rounded-full bg-fp-ink px-2 py-0.5 text-[11px] font-bold text-white">My team</span>}
              <span className="text-sm text-fp-ink-2">{due > 0 ? `${due} due` : 'All done'}</span>
            </h2>
            <ul className="rounded-card bg-card">
              {list.map((p) => (
                <li key={p.player_id} className="border-b border-[#EDEDED] last:border-b-0">
                  <Link href={`/reviews/${p.player_id}`} className="flex min-h-[56px] items-center gap-3 px-4 py-2">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-base font-bold text-fp-ink">
                        {p.first_name} {p.last_name}
                      </span>
                      <span className="block text-[13px] text-fp-ink-2">
                        {p.last_review ? `Last review ${niceDate(p.last_review)}` : 'No review yet'}
                      </span>
                    </span>
                    {p.due ? (
                      <span className="shrink-0 rounded-full bg-primary/10 px-2.5 py-1 text-xs font-bold text-primary">Due</span>
                    ) : (
                      <span className="shrink-0 rounded-full bg-status-present/10 px-2.5 py-1 text-xs font-bold text-status-present">
                        Done
                      </span>
                    )}
                    <ChevronRight className="h-4 w-4 shrink-0 text-fp-ink-3" />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )
      })}
      {rows.length === 0 && <p className="rounded-card bg-card px-5 py-4 text-sm text-fp-ink-2">No players on any team yet.</p>}
    </div>
  )
}
