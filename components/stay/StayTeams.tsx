'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Check, ChevronDown, EyeOff, Eye, Loader2, Megaphone } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { untyped } from '@/lib/checkin/db'
import { useToast } from '@/components/ui/toast'
import { SHOUTOUT_REASONS, shoutoutLabel, shortDate, type StayTeamPoints, type StayWindow } from '@/lib/stay'

const field = 'h-11 w-full rounded-xl border border-[#DADADA] bg-white px-3 text-base text-fp-ink'
const dark = 'inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-fp-ink px-4 text-sm font-bold text-white disabled:opacity-50'

function msg(error: { message?: string } | null) {
  const m = (error?.message || '').replace(/^.*?ERROR:\s*/, '').trim()
  return m ? m.charAt(0).toUpperCase() + m.slice(1) : "Couldn't save. Try again."
}

/** STAY team points for a window, huddle ticks and shout-outs (049). */
export function StayTeams({
  windows,
  players,
  isLead,
}: {
  windows: StayWindow[]
  players: { player_id: string; name: string; team_name: string }[]
  isLead: boolean
}) {
  const db = useMemo(() => untyped(createClient()), [])
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Singapore' }).format(new Date())
  const current = [...windows].filter((w) => w.starts_on <= today).sort((a, b) => b.starts_on.localeCompare(a.starts_on))[0]
  const [wid, setWid] = useState(current?.id || windows[0]?.id || '')
  const [teams, setTeams] = useState<StayTeamPoints[] | null>(null)
  const [open, setOpen] = useState<string | null>(null)

  const load = useCallback(() => {
    if (!wid) return setTeams([])
    db.rpc('stay_team_points', { p_window_id: wid }).then(({ data }) => setTeams((data as StayTeamPoints[]) || []))
  }, [db, wid])
  useEffect(load, [load])

  return (
    <div className="space-y-4">
      <ShoutoutForm players={players} onSaved={load} />

      {windows.length === 0 ? (
        <p className="rounded-card bg-card p-5 text-[15px] text-fp-ink-2">Add a window first: team points are counted per window.</p>
      ) : (
        <>
          <div className="flex gap-2 overflow-x-auto pb-1">
            {windows.map((w) => (
              <button
                key={w.id}
                type="button"
                onClick={() => setWid(w.id)}
                className={`shrink-0 rounded-full px-4 py-2 text-sm font-semibold ${w.id === wid ? 'bg-fp-ink text-white' : 'bg-card text-fp-ink-2'}`}
              >
                {w.label}
              </button>
            ))}
          </div>
          {teams === null ? (
            <div className="flex justify-center py-10 text-fp-ink-3">
              <Loader2 className="h-6 w-6 animate-spin" />
            </div>
          ) : teams.length === 0 ? (
            <p className="rounded-card bg-card p-5 text-[15px] text-fp-ink-2">No STAY teams yet. Mark teams as STAY on the STAY page.</p>
          ) : (
            teams.map((t) => (
              <TeamCard
                key={t.team_id}
                t={t}
                open={open === t.team_id}
                onToggle={() => setOpen(open === t.team_id ? null : t.team_id)}
                isLead={isLead}
                onSaved={load}
              />
            ))
          )}
        </>
      )}
    </div>
  )
}

function ShoutoutForm({ players, onSaved }: { players: { player_id: string; name: string; team_name: string }[]; onSaved: () => void }) {
  const db = useMemo(() => untyped(createClient()), [])
  const toast = useToast()
  const [player, setPlayer] = useState('')
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)

  async function give() {
    setBusy(true)
    const { error } = await db.rpc('give_shoutout', { p_player_id: player, p_reason: reason })
    setBusy(false)
    if (error) return toast.error(msg(error))
    toast.success('Shout-out given · +1')
    setPlayer('')
    setReason('')
    onSaved()
  }

  return (
    <section className="space-y-3 rounded-card bg-card p-5">
      <div className="flex items-center gap-2">
        <Megaphone className="h-5 w-5 text-primary" />
        <h2 className="text-[17px] font-bold text-fp-ink">Give a shout-out</h2>
      </div>
      <p className="text-sm text-fp-ink-2">From the reflection circle cards. The player gets +1 and it shows on their team page.</p>
      <select value={player} onChange={(e) => setPlayer(e.target.value)} className={field}>
        <option value="">Who?</option>
        {players.map((p) => (
          <option key={p.player_id} value={p.player_id}>
            {p.name} · {p.team_name}
          </option>
        ))}
      </select>
      <div className="grid grid-cols-2 gap-2">
        {SHOUTOUT_REASONS.map((r) => (
          <button
            key={r.key}
            type="button"
            onClick={() => setReason(r.key)}
            className={`min-h-[44px] rounded-xl px-2 py-2 text-[13px] font-semibold ${reason === r.key ? 'bg-fp-ink text-white' : 'bg-[#F4F4F2] text-fp-ink'}`}
          >
            {r.label}
          </button>
        ))}
      </div>
      <button type="button" onClick={give} disabled={busy || !player || !reason} className={`${dark} w-full`}>
        {busy && <Loader2 className="h-4 w-4 animate-spin" />} Give shout-out
      </button>
    </section>
  )
}

function Item({ label, points, max, children }: { label: string; points: number; max: string; children: React.ReactNode }) {
  return (
    <div className="rounded-xl bg-[#FAFAF8] p-3">
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-sm font-bold text-fp-ink">{label}</p>
        <p className="shrink-0 text-sm font-bold text-fp-ink">
          +{points} <span className="font-normal text-fp-ink-3">/ {max}</span>
        </p>
      </div>
      <div className="mt-1 text-[13px] text-fp-ink-2">{children}</div>
    </div>
  )
}

function TeamCard({
  t,
  open,
  onToggle,
  isLead,
  onSaved,
}: {
  t: StayTeamPoints
  open: boolean
  onToggle: () => void
  isLead: boolean
  onSaved: () => void
}) {
  const db = useMemo(() => untyped(createClient()), [])
  const toast = useToast()
  const [busy, setBusy] = useState<string | null>(null)

  async function tick(date: string, huddle: boolean, reflection: boolean) {
    setBusy(date)
    const { error } = await db.rpc('tick_stay_huddle', {
      p_window_id: t.window_id,
      p_team_id: t.team_id,
      p_match_date: date,
      p_huddle: huddle,
      p_reflection: reflection,
    })
    setBusy(null)
    if (error) return toast.error(msg(error))
    onSaved()
  }

  async function hide(id: string, hidden: boolean) {
    const { error } = await db.rpc('hide_shoutout', { p_id: id, p_hidden: hidden })
    if (error) return toast.error(msg(error))
    toast.success(hidden ? 'Shout-out hidden' : 'Shout-out shown again')
    onSaved()
  }

  return (
    <article className="overflow-hidden rounded-card bg-card">
      <button type="button" onClick={onToggle} className="flex w-full items-center gap-3 p-4 text-left">
        <span className="flex-1">
          <span className="block text-[17px] font-bold text-fp-ink">{t.team_name}</span>
          <span className="block text-[13px] text-fp-ink-2">
            {t.shoutouts.filter((s) => !s.hidden).length} shout-outs · {t.weekly.reached} players with 3+ sessions
          </span>
        </span>
        <span className="font-display text-3xl text-fp-ink">{t.total}</span>
        <ChevronDown className={`h-5 w-5 text-fp-ink-3 transition ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div className="space-y-2 border-t border-[#EDEDEB] p-4">
          <Item label="Huddle and reflection" points={t.huddles.points} max={`${t.huddles.days.length}`}>
            {t.huddles.days.length === 0 ? (
              'No match days in this window.'
            ) : (
              <ul className="mt-1 space-y-1.5">
                {t.huddles.days.map((d) => (
                  <li key={d.date} className="flex items-center gap-2">
                    <span className="w-16 shrink-0 font-semibold text-fp-ink">{shortDate(d.date)}</span>
                    {(['huddle', 'reflection'] as const).map((k) => (
                      <button
                        key={k}
                        type="button"
                        disabled={busy === d.date}
                        onClick={() => tick(d.date, k === 'huddle' ? !d.huddle : d.huddle, k === 'reflection' ? !d.reflection : d.reflection)}
                        className={`inline-flex min-h-[36px] items-center gap-1 rounded-lg px-2.5 text-[12px] font-semibold ${
                          d[k] ? 'bg-status-present text-white' : 'bg-white text-fp-ink ring-1 ring-[#DADADA]'
                        }`}
                      >
                        {d[k] && <Check className="h-3.5 w-3.5" />}
                        {k === 'huddle' ? 'Opening huddle' : 'Closing reflection'}
                      </button>
                    ))}
                  </li>
                ))}
              </ul>
            )}
          </Item>
          <Item label="5 players with 3+ weekly sessions" points={t.weekly.points} max="2">
            {t.weekly.reached} of 5 players have reached 3 sessions{t.weekly.fixed ? ' (fixed on match day 1)' : ''}.
            {t.weekly.players.length > 0 && (
              <span className="mt-1 block">{t.weekly.players.map((p) => `${p.name} ${p.sessions}`).join(' · ')}</span>
            )}
          </Item>
          <Item label="Both wellbeing checks" points={t.surveys.points} max="3">
            {t.surveys.done} of {t.surveys.squad} done ({t.surveys.squad ? Math.round((100 * t.surveys.done) / t.surveys.squad) : 0}%). 80% gives +3, 50% gives +1.
            {t.surveys.todo.length > 0 && <span className="mt-1 block">Still to do: {t.surveys.todo.join(', ')}</span>}
          </Item>
          <Item label="New friends" points={t.friends.points} max="2">
            {t.friends.names.length ? t.friends.names.join(', ') : 'None yet. A new player counts once they come to their get-started session.'}
          </Item>
          <div className="pt-1">
            <p className="text-sm font-bold text-fp-ink">Shout-outs</p>
            {t.shoutouts.length === 0 ? (
              <p className="text-[13px] text-fp-ink-3">None yet this window.</p>
            ) : (
              <ul className="mt-1 divide-y divide-[#EDEDEB]">
                {t.shoutouts.map((s) => (
                  <li key={s.id} className={`flex items-center gap-2 py-2 text-[13px] ${s.hidden ? 'opacity-50' : ''}`}>
                    <span className="flex-1">
                      <b className="text-fp-ink">{s.name}</b> <span className="text-fp-ink-2">· {shoutoutLabel(s.reason)} · {shortDate(s.given_on)}</span>
                    </span>
                    {isLead && (
                      <button type="button" onClick={() => hide(s.id, !s.hidden)} className="rounded-lg p-1.5 text-fp-ink-2 hover:bg-[#F4F4F2]" aria-label={s.hidden ? 'Show' : 'Hide'}>
                        {s.hidden ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </article>
  )
}
