'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Check, Loader2, Search, Star } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { untyped } from '@/lib/checkin/db'
import { useToast } from '@/components/ui/toast'
import { fmt, type PointRule, type TeamPointsRow } from '@/lib/points'

/**
 * Pick a team (mine first), tap a player, tap a reason. Each reason once per player a day.
 * There is no ranking: players are listed by name, never by points.
 */
export function PointsBoard({ rows, rules }: { rows: TeamPointsRow[]; rules: PointRule[] }) {
  const db = useMemo(() => untyped(createClient()), [])
  const router = useRouter()
  const toast = useToast()
  const teams = useMemo(() => {
    const m = new Map<string, { id: string; name: string; mine: boolean }>()
    for (const r of rows) m.set(r.team_id, { id: r.team_id, name: r.team_name, mine: (m.get(r.team_id)?.mine || false) || r.my_team })
    return Array.from(m.values()).sort((a, b) => Number(b.mine) - Number(a.mine) || a.name.localeCompare(b.name))
  }, [rows])
  const [team, setTeam] = useState(teams[0]?.id || '')
  const [q, setQ] = useState('')
  const [open, setOpen] = useState<string | null>(null)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [given, setGiven] = useState<Set<string>>(new Set())

  const needle = q.trim().toLowerCase()
  const list = rows
    .filter((r) => (needle ? `${r.first_name} ${r.last_name}`.toLowerCase().includes(needle) : r.team_id === team))
    .filter((r, i, all) => all.findIndex((x) => x.player_id === r.player_id) === i)
    .sort((a, b) => a.first_name.localeCompare(b.first_name))

  async function give(p: TeamPointsRow, rule: PointRule) {
    const k = `${p.player_id}:${rule.key}`
    setBusy(k)
    const { error } = await db.rpc('give_points', { p_player_id: p.player_id, p_rule_key: rule.key, p_note: note || null })
    setBusy(null)
    if (error) {
      if (/already given/.test(error.message)) {
        setGiven(new Set(given).add(k))
        return toast.error(`${p.first_name} already got ${rule.label} today`)
      }
      return toast.error(/not allowed/.test(error.message) ? "You can't give points to this player." : "Couldn't save. Try again.")
    }
    setGiven(new Set(given).add(k))
    setNote('')
    toast.success(`+${rule.points} ${rule.label} for ${p.first_name}`)
    router.refresh()
  }

  return (
    <div className="space-y-3">
      <label className="relative block">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-fp-ink-3" />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Find a player in any team"
          className="h-11 w-full rounded-xl border border-[#DADADA] bg-white pl-9 pr-3 text-base text-fp-ink"
        />
      </label>
      {!needle && (
        <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
          {teams.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTeam(t.id)}
              className={`h-9 shrink-0 rounded-full px-4 text-sm font-bold ${team === t.id ? 'bg-fp-ink text-white' : 'bg-card text-fp-ink-2'}`}
            >
              {t.name}
            </button>
          ))}
        </div>
      )}
      <ul className="rounded-card bg-card">
        {list.map((p) => {
          const expanded = open === p.player_id
          return (
            <li key={p.player_id} className="border-b border-[#EDEDED] last:border-b-0">
              <button
                type="button"
                onClick={() => {
                  setOpen(expanded ? null : p.player_id)
                  setNote('')
                }}
                className="flex min-h-[60px] w-full items-center gap-3 px-4 py-2 text-left"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-base font-bold text-fp-ink">
                    {p.first_name} {p.last_name}
                  </span>
                  {p.today > 0 && <span className="block text-[13px] font-semibold text-status-present">+{p.today} today</span>}
                </span>
                <span className="flex shrink-0 items-center gap-1 font-display text-xl text-fp-ink">
                  <Star className="h-4 w-4 fill-[#FFC93C] text-[#FFC93C]" /> {fmt(p.total)}
                </span>
              </button>
              {expanded && (
                <div className="space-y-3 px-4 pb-4">
                  <div className="grid grid-cols-2 gap-2">
                    {rules.map((r) => {
                      const k = `${p.player_id}:${r.key}`
                      const done = given.has(k)
                      return (
                        <button
                          key={r.key}
                          type="button"
                          disabled={busy === k || done}
                          onClick={() => give(p, r)}
                          className={`flex min-h-[56px] flex-col items-center justify-center rounded-xl px-2 text-center ${
                            done ? 'bg-status-present/10 text-status-present' : 'bg-[#F4F4F2] text-fp-ink active:bg-[#E8E8E6]'
                          }`}
                        >
                          <span className="flex items-center gap-1 text-sm font-bold">
                            {busy === k ? <Loader2 className="h-4 w-4 animate-spin" /> : done && <Check className="h-4 w-4" />}
                            {r.label}
                          </span>
                          <span className="text-[13px] font-semibold opacity-70">+{r.points}</span>
                        </button>
                      )
                    })}
                  </div>
                  <input
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    maxLength={200}
                    placeholder="Note (optional), e.g. helped set up the cones"
                    className="h-11 w-full rounded-xl border border-[#DADADA] bg-white px-3 text-[15px] text-fp-ink"
                  />
                  <Link href={`/players/${p.player_id}#points`} className="inline-block text-sm font-semibold text-primary">
                    See all {p.first_name}&apos;s points
                  </Link>
                </div>
              )}
            </li>
          )
        })}
        {list.length === 0 && <li className="px-4 py-4 text-sm text-fp-ink-2">No players found.</li>}
      </ul>
    </div>
  )
}
