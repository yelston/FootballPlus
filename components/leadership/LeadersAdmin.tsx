'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2 } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { untyped } from '@/lib/checkin/db'
import { useToast } from '@/components/ui/toast'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { shortDate } from '@/lib/points'
import type { LeadershipRole, PickPlayer, RoleEntry } from '@/lib/leadership'

const field = 'h-11 w-full rounded-xl border border-[#DADADA] bg-white px-3 text-base text-fp-ink'
const label = 'block text-[13px] font-semibold text-fp-ink-2'

/** Coaches: give a role to a player on the team, and see the team's role log. */
export function LeadersAdmin({
  teams,
  team,
  players,
  buddies,
  roles,
  entries,
  today,
  preselect,
}: {
  teams: { id: string; name: string }[]
  team: { id: string; name: string }
  players: PickPlayer[]
  buddies: PickPlayer[]
  roles: LeadershipRole[]
  entries: RoleEntry[]
  today: string
  preselect: string | null
}) {
  const db = useMemo(() => untyped(createClient()), [])
  const router = useRouter()
  const toast = useToast()
  const [player, setPlayer] = useState(preselect && players.some((p) => p.id === preselect) ? preselect : '')
  const [role, setRole] = useState('')
  const [buddy, setBuddy] = useState('')
  const [date, setDate] = useState(today)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [removing, setRemoving] = useState<RoleEntry | null>(null)

  const chosen = roles.find((r) => r.key === role)
  const me = players.find((p) => p.id === player)
  // Buddies: younger players when we know both birthdays, otherwise everyone else.
  const buddyList = buddies.filter((b) => b.id !== player && (!me?.dob || !b.dob || b.dob > me.dob))
  const current = entries.filter((e) => e.ongoing && !e.ended_on)
  const past = entries.filter((e) => !(e.ongoing && !e.ended_on))

  async function give() {
    setBusy('give')
    const { error } = await db.rpc('give_role', {
      p_player_id: player,
      p_role_key: role,
      p_team_id: team.id,
      p_buddy_player_id: chosen?.needs_buddy ? buddy : null,
      p_started_on: date,
      p_note: note,
    })
    setBusy(null)
    if (error) {
      const m = error.message
      return toast.error(
        m.includes('already has') ? `${me?.name} already has this role.` : m.includes('pick a date') ? 'Pick a date in the last year.' : m.includes('not allowed') ? "You can't give roles on this team." : "Couldn't save. Try again."
      )
    }
    toast.success(`${me?.name}: ${chosen?.label}${chosen && chosen.points > 0 ? ` · +${chosen.points}` : ''}`)
    setRole('')
    setBuddy('')
    setNote('')
    router.refresh()
  }

  async function end(e: RoleEntry) {
    setBusy(e.id)
    const { error } = await db.rpc('end_role', { p_entry_id: e.id })
    setBusy(null)
    if (error) return toast.error("Couldn't change it. Try again.")
    toast.success(`${e.player_name} is no longer ${e.role_label.toLowerCase()}. The badge stays.`)
    router.refresh()
  }

  async function remove(e: RoleEntry) {
    setBusy(e.id)
    const { error } = await db.rpc('remove_role', { p_entry_id: e.id })
    setBusy(null)
    setRemoving(null)
    if (error) return toast.error("Couldn't remove it.")
    router.refresh()
  }

  const row = (e: RoleEntry) => (
    <li key={e.id} className="flex min-h-[60px] items-center gap-3 px-4 py-2">
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] font-semibold text-fp-ink">
          {e.player_name} · {e.role_label}
        </span>
        <span className="block truncate text-[13px] text-fp-ink-2">
          {[e.buddy_name ? `Buddy for ${e.buddy_name}` : null, e.ongoing ? `Since ${shortDate(e.started_on)}${e.ended_on ? ` to ${shortDate(e.ended_on)}` : ''}` : shortDate(e.started_on), e.note, e.given_by_name]
            .filter(Boolean)
            .join(' · ')}
        </span>
      </span>
      {e.can_end && (
        <button type="button" disabled={!!busy} onClick={() => end(e)} className="flex h-10 shrink-0 items-center rounded-xl border border-[#DADADA] bg-white px-3 text-sm font-semibold text-fp-ink disabled:opacity-40">
          {busy === e.id ? <Loader2 className="h-4 w-4 animate-spin" /> : 'End'}
        </button>
      )}
      {e.can_remove && (
        <button type="button" disabled={!!busy} onClick={() => setRemoving(e)} className="h-10 shrink-0 px-1 text-sm font-semibold text-fp-ink-3 disabled:opacity-40">
          Remove
        </button>
      )}
    </li>
  )

  return (
    <div className="space-y-4">
      <ConfirmDialog
        open={!!removing}
        title="Remove this entry?"
        description={removing ? `${removing.player_name} · ${removing.role_label} · ${shortDate(removing.started_on)}. Its points are taken back. Use this for mistakes only.` : undefined}
        confirmLabel="Remove"
        loading={!!removing && busy === removing.id}
        onConfirm={() => (removing ? remove(removing) : undefined)}
        onOpenChange={(o) => !o && setRemoving(null)}
      />
      <select value={team.id} onChange={(e) => router.push(`/leaders?team=${e.target.value}`)} className={field} aria-label="Team">
        {teams.map((t) => (
          <option key={t.id} value={t.id}>
            {t.name}
          </option>
        ))}
      </select>

      <section className="space-y-3 rounded-card bg-card p-4">
        <h2 className="text-[17px] font-bold text-fp-ink">Give a role</h2>
        <label className="block space-y-1">
          <span className={label}>Player</span>
          <select value={player} onChange={(e) => setPlayer(e.target.value)} className={field}>
            <option value="">Pick a player</option>
            {players.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <label className="block space-y-1">
          <span className={label}>Role</span>
          <select value={role} onChange={(e) => setRole(e.target.value)} className={field}>
            <option value="">Pick a role</option>
            {roles.map((r) => (
              <option key={r.key} value={r.key}>
                {r.label}
                {r.points > 0 ? ` · +${r.points}` : ''}
              </option>
            ))}
          </select>
          {chosen?.description && <span className="block text-[13px] text-fp-ink-3">{chosen.description}{chosen.ongoing ? '. Stays until you end it.' : '.'}</span>}
        </label>
        {chosen?.needs_buddy && (
          <label className="block space-y-1">
            <span className={label}>Buddy for (a younger player)</span>
            <select value={buddy} onChange={(e) => setBuddy(e.target.value)} className={field}>
              <option value="">Pick a player</option>
              {buddyList.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <div className="grid grid-cols-2 gap-3">
          <label className="block space-y-1">
            <span className={label}>{chosen?.ongoing ? 'Starting' : 'Date'}</span>
            <input type="date" value={date} max={today} onChange={(e) => setDate(e.target.value)} className={field} />
          </label>
          <label className="block space-y-1">
            <span className={label}>Note (optional)</span>
            <input value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} placeholder="e.g. v Lions FC" className={field} />
          </label>
        </div>
        <button
          type="button"
          disabled={!player || !role || (chosen?.needs_buddy && !buddy) || busy === 'give'}
          onClick={give}
          className="flex h-12 w-full items-center justify-center gap-1.5 rounded-xl bg-primary text-base font-bold text-white disabled:opacity-40"
        >
          {busy === 'give' && <Loader2 className="h-4 w-4 animate-spin" />} Give role
        </button>
      </section>

      <section>
        <h2 className="mb-2 px-1 text-xs font-semibold uppercase tracking-wide text-fp-ink-3">Current roles · {team.name}</h2>
        {current.length === 0 ? (
          <p className="rounded-card bg-card px-4 py-4 text-sm text-fp-ink-2">No captain or buddies yet.</p>
        ) : (
          <ul className="divide-y divide-fp-line overflow-hidden rounded-card bg-card">{current.map(row)}</ul>
        )}
      </section>
      {past.length > 0 && (
        <section>
          <h2 className="mb-2 px-1 text-xs font-semibold uppercase tracking-wide text-fp-ink-3">Role log</h2>
          <ul className="divide-y divide-fp-line overflow-hidden rounded-card bg-card">{past.map(row)}</ul>
        </section>
      )}
    </div>
  )
}
