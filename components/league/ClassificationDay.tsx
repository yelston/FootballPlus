'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2, Shuffle, Trash2, Trophy } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { untyped } from '@/lib/checkin/db'
import { useToast } from '@/components/ui/toast'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'

export interface DayLeague {
  id: string
  name: string
  age_groups: string[]
  classification_date: string
  day_start: string
  pitches: number
  game_minutes: number
  gap_minutes: number
}

export interface DayTeam {
  id: string
  age_group: string
  club: string
  team_name: string
  status: 'pending' | 'approved' | 'withdrawn'
  pool: 'A' | 'B' | null
  pool_seed: number | null
  final_position: number | null
  division: number | null
}

export interface DayMatch {
  id: string
  age_group: string
  stage: 'pool' | 'placement'
  pool: 'A' | 'B' | null
  round: number | null
  placement_for: number | null
  home_team_id: string | null
  away_team_id: string | null
  home_label: string | null
  away_label: string | null
  kickoff: string
  pitch: number
  home_score: number | null
  away_score: number | null
  winner_team_id: string | null
  status: 'scheduled' | 'played' | 'cancelled'
}

export interface PoolRow {
  age_group: string
  pool: 'A' | 'B'
  team_id: string
  team_name: string
  played: number
  won: number
  drawn: number
  lost: number
  goals_for: number
  goals_against: number
  points: number
  pos: number
}

type Tab = 'setup' | 'fixtures' | 'tables'

function niceDate(d: string) {
  return new Intl.DateTimeFormat('en-SG', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(`${d}T00:00:00Z`)
  )
}

function niceTime(t: string) {
  const [h, m] = t.split(':').map(Number)
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')}${h < 12 ? 'am' : 'pm'}`
}

function addMinutes(t: string, mins: number) {
  const [h, m] = t.split(':').map(Number)
  const total = h * 60 + m + mins
  return `${String(Math.floor(total / 60) % 24).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`
}

function ordinal(n: number) {
  const s = ['th', 'st', 'nd', 'rd']
  const v = n % 100
  return n + (s[(v - 20) % 10] || s[v] || s[0])
}

const field = 'h-11 w-full rounded-xl border border-[#DADADA] bg-white px-3 text-base text-fp-ink'

/** Coordinator screen for the 23 Jan classification round. */
export function ClassificationDay({
  league,
  teams,
  matches,
  table,
}: {
  league: DayLeague
  teams: DayTeam[]
  matches: DayMatch[]
  table: PoolRow[]
}) {
  const db = useMemo(() => untyped(createClient()), [])
  const router = useRouter()
  const toast = useToast()
  const hasFixtures = matches.length > 0
  const [tab, setTab] = useState<Tab>(hasFixtures ? 'fixtures' : 'setup')
  const [busy, setBusy] = useState<string | null>(null)
  const [clearOpen, setClearOpen] = useState(false)
  const [group, setGroup] = useState<string>('all')
  const [settings, setSettings] = useState({
    classification_date: league.classification_date,
    day_start: league.day_start.slice(0, 5),
    pitches: league.pitches,
    game_minutes: league.game_minutes,
    gap_minutes: league.gap_minutes,
  })

  const name = useMemo(() => new Map(teams.map((t) => [t.id, t.team_name])), [teams])
  const groupsWithPools = league.age_groups.filter((g) => teams.some((t) => t.age_group === g && t.pool))
  const settingsChanged =
    settings.classification_date !== league.classification_date ||
    settings.day_start !== league.day_start.slice(0, 5) ||
    settings.pitches !== league.pitches ||
    settings.game_minutes !== league.game_minutes ||
    settings.gap_minutes !== league.gap_minutes
  const lastKickoff = matches.reduce((a, m) => (m.kickoff > a ? m.kickoff : a), '00:00')
  const played = matches.filter((m) => m.status === 'played').length

  function problem(error: { message?: string } | null) {
    const msg = error?.message || ''
    if (/need an even number/.test(msg)) return 'Needs an even number of confirmed teams, from 4 to 16.'
    if (/draw the pools/.test(msg)) return 'Draw the pools first.'
    if (/already/.test(msg)) return 'Fixtures already exist. Clear them first.'
    if (/penalties/.test(msg)) return 'Pick who won on penalties.'
    if (/not allowed/.test(msg)) return 'Only admins can do this.'
    return "Couldn't save. Try again."
  }

  async function saveSettings() {
    setBusy('settings')
    const { error } = await db.from('leagues').update(settings).eq('id', league.id)
    setBusy(null)
    if (error) return toast.error("Couldn't save. Check the numbers and try again.")
    toast.success('Day settings saved')
    router.refresh()
  }

  async function draw(g: string) {
    setBusy(`draw-${g}`)
    const { error } = await db.rpc('league_draw_pools', { p_league_id: league.id, p_age_group: g })
    setBusy(null)
    if (error) return toast.error(problem(error))
    toast.success(`${g} pools drawn`)
    router.refresh()
  }

  async function makeFixtures() {
    setBusy('make')
    const { data, error } = await db.rpc('league_make_classification', { p_league_id: league.id })
    setBusy(null)
    if (error) return toast.error(problem(error))
    toast.success(`${data} games made`)
    setTab('fixtures')
    router.refresh()
  }

  async function clearFixtures() {
    setBusy('clear')
    const { error } = await db.rpc('league_clear_classification', { p_league_id: league.id })
    setBusy(null)
    setClearOpen(false)
    if (error) return toast.error(problem(error))
    toast.success('Fixtures cleared')
    setTab('setup')
    router.refresh()
  }

  const shownMatches = matches.filter((m) => group === 'all' || m.age_group === group)
  const byKickoff = shownMatches.reduce<Record<string, DayMatch[]>>((acc, m) => {
    ;(acc[m.kickoff] ||= []).push(m)
    return acc
  }, {})

  return (
    <div className="space-y-4">
      <div>
        <p className="text-[13px] font-semibold text-fp-ink-2">{league.name}</p>
        <h1 className="font-display text-4xl text-fp-ink md:text-5xl">Classification round</h1>
        <p className="mt-1 text-[15px] text-fp-ink-2">
          {niceDate(league.classification_date)} · from {niceTime(league.day_start)}
          {hasFixtures && ` to ${niceTime(addMinutes(lastKickoff, league.game_minutes))}`}
          {hasFixtures && ` · ${played} of ${matches.length} played`}
        </p>
      </div>

      <div className="flex gap-1 rounded-xl bg-[#EDEDEB] p-1" role="tablist">
        {(['setup', 'fixtures', 'tables'] as Tab[]).map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            className={`h-10 flex-1 rounded-lg text-sm font-bold ${tab === t ? 'bg-white text-fp-ink shadow-sm' : 'text-fp-ink-2'}`}
          >
            {t === 'setup' ? 'Pools' : t === 'fixtures' ? 'Fixtures' : 'Tables'}
          </button>
        ))}
      </div>

      {tab === 'setup' && (
        <>
          <section className="space-y-3 rounded-card bg-card p-5">
            <h2 className="text-[17px] font-bold text-fp-ink">Day settings</h2>
            {hasFixtures && <p className="text-sm text-fp-ink-2">Clear the fixtures to change these.</p>}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              <label className="col-span-2 space-y-1 sm:col-span-1">
                <span className="block text-[13px] font-semibold text-fp-ink-2">Date</span>
                <input
                  type="date"
                  disabled={hasFixtures}
                  value={settings.classification_date}
                  onChange={(e) => setSettings({ ...settings, classification_date: e.target.value })}
                  className={field}
                />
              </label>
              <label className="space-y-1">
                <span className="block text-[13px] font-semibold text-fp-ink-2">First kick-off</span>
                <input
                  type="time"
                  disabled={hasFixtures}
                  value={settings.day_start}
                  onChange={(e) => setSettings({ ...settings, day_start: e.target.value })}
                  className={field}
                />
              </label>
              {(
                [
                  ['pitches', 'Pitches', 1, 12],
                  ['game_minutes', 'Game (min)', 5, 90],
                  ['gap_minutes', 'Break (min)', 0, 60],
                ] as const
              ).map(([k, l, min, max]) => (
                <label key={k} className="space-y-1">
                  <span className="block text-[13px] font-semibold text-fp-ink-2">{l}</span>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={min}
                    max={max}
                    disabled={hasFixtures}
                    value={settings[k]}
                    onChange={(e) => setSettings({ ...settings, [k]: Number(e.target.value) })}
                    className={field}
                  />
                </label>
              ))}
            </div>
            {settingsChanged && !hasFixtures && (
              <button
                type="button"
                onClick={saveSettings}
                disabled={busy === 'settings'}
                className="h-11 rounded-xl bg-primary px-4 text-sm font-bold text-white disabled:opacity-60"
              >
                Save settings
              </button>
            )}
          </section>

          {league.age_groups.map((g) => {
            const confirmed = teams.filter((t) => t.age_group === g && t.status === 'approved')
            const ok = confirmed.length >= 4 && confirmed.length <= 16 && confirmed.length % 2 === 0
            const drawn = confirmed.some((t) => t.pool)
            return (
              <section key={g} className="space-y-3 rounded-card bg-card p-5">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-display text-3xl text-fp-ink">{g}</h2>
                  <span className="flex-1 text-sm font-semibold text-fp-ink-2">{confirmed.length} confirmed teams</span>
                  {!hasFixtures && (
                    <button
                      type="button"
                      disabled={!ok || busy === `draw-${g}`}
                      onClick={() => draw(g)}
                      className="flex h-11 items-center gap-1.5 rounded-xl bg-fp-ink px-4 text-sm font-semibold text-white disabled:opacity-40"
                    >
                      {busy === `draw-${g}` ? <Loader2 className="h-4 w-4 animate-spin" /> : <Shuffle className="h-4 w-4" />}
                      {drawn ? 'Draw again' : 'Draw pools'}
                    </button>
                  )}
                </div>
                {!ok && (
                  <p className="text-sm text-status-absent">Needs an even number of confirmed teams, from 4 to 16.</p>
                )}
                {drawn ? (
                  <div className="grid grid-cols-2 gap-3">
                    {(['A', 'B'] as const).map((p) => (
                      <div key={p}>
                        <p className="mb-1 text-[13px] font-bold uppercase tracking-wide text-fp-ink-3">Pool {p}</p>
                        <ul className="space-y-1">
                          {confirmed
                            .filter((t) => t.pool === p)
                            .sort((a, b) => (a.pool_seed || 0) - (b.pool_seed || 0))
                            .map((t) => (
                              <li key={t.id} className="truncate rounded-lg bg-[#F4F4F2] px-3 py-2 text-sm font-semibold text-fp-ink">
                                {t.team_name}
                              </li>
                            ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                ) : (
                  ok && <p className="text-sm text-fp-ink-2">Teams are split at random into Pool A and Pool B.</p>
                )}
              </section>
            )
          })}

          <section className="space-y-3 rounded-card bg-card p-5">
            <h2 className="text-[17px] font-bold text-fp-ink">Fixtures</h2>
            {hasFixtures ? (
              <>
                <p className="text-sm text-fp-ink-2">
                  {matches.length} games on {league.pitches} pitches, {niceTime(league.day_start)} to{' '}
                  {niceTime(addMinutes(lastKickoff, league.game_minutes))}. Clearing removes every game and result.
                </p>
                <button
                  type="button"
                  onClick={() => setClearOpen(true)}
                  className="flex h-11 items-center gap-1.5 rounded-xl border border-[#DADADA] px-4 text-sm font-semibold text-fp-ink"
                >
                  <Trash2 className="h-4 w-4" /> Clear fixtures
                </button>
              </>
            ) : (
              <>
                <p className="text-sm text-fp-ink-2">
                  Each team plays everyone in its pool. Then 1st plays 1st, 2nd plays 2nd and so on, to set final positions. The
                  top half go to Division 1.
                  {groupsWithPools.length > 0 && ` Fixtures will be made for ${groupsWithPools.join(', ')}.`}
                </p>
                <button
                  type="button"
                  disabled={groupsWithPools.length === 0 || settingsChanged || busy === 'make'}
                  onClick={makeFixtures}
                  className="flex h-11 items-center gap-1.5 rounded-xl bg-primary px-4 text-sm font-bold text-white disabled:opacity-40"
                >
                  {busy === 'make' && <Loader2 className="h-4 w-4 animate-spin" />} Make fixtures
                </button>
                {settingsChanged && <p className="text-sm text-fp-ink-2">Save the day settings first.</p>}
              </>
            )}
          </section>
        </>
      )}

      {tab === 'fixtures' &&
        (hasFixtures ? (
          <>
            <div className="flex flex-wrap gap-2">
              {['all', ...groupsWithPools].map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => setGroup(g)}
                  className={`h-9 rounded-full px-4 text-sm font-bold ${group === g ? 'bg-fp-ink text-white' : 'bg-card text-fp-ink-2'}`}
                >
                  {g === 'all' ? 'All' : g}
                </button>
              ))}
            </div>
            {Object.entries(byKickoff).map(([k, list]) => (
              <section key={k} className="space-y-2">
                <h2 className="px-1 font-display text-2xl text-fp-ink">{niceTime(k)}</h2>
                <ul className="rounded-card bg-card">
                  {list.map((m) => (
                    <MatchRow key={m.id} m={m} name={name} />
                  ))}
                </ul>
              </section>
            ))}
          </>
        ) : (
          <p className="rounded-card bg-card px-5 py-4 text-sm text-fp-ink-2">No fixtures yet. Draw the pools and make fixtures first.</p>
        ))}

      {tab === 'tables' &&
        (groupsWithPools.length === 0 ? (
          <p className="rounded-card bg-card px-5 py-4 text-sm text-fp-ink-2">Tables show once the pools are drawn.</p>
        ) : (
          groupsWithPools.map((g) => {
            const finals = teams
              .filter((t) => t.age_group === g && t.final_position)
              .sort((a, b) => (a.final_position || 0) - (b.final_position || 0))
            return (
              <section key={g} className="space-y-3 rounded-card bg-card p-5">
                <h2 className="font-display text-3xl text-fp-ink">{g}</h2>
                {(['A', 'B'] as const).map((p) => (
                  <div key={p} className="overflow-x-auto">
                    <table className="w-full min-w-[320px] text-sm">
                      <thead>
                        <tr className="text-left text-[12px] font-bold uppercase tracking-wide text-fp-ink-3">
                          <th className="py-1 pr-2">Pool {p}</th>
                          <th className="w-8 text-center">P</th>
                          <th className="w-8 text-center">W</th>
                          <th className="w-8 text-center">D</th>
                          <th className="w-8 text-center">L</th>
                          <th className="w-10 text-center">GD</th>
                          <th className="w-10 text-center">Pts</th>
                        </tr>
                      </thead>
                      <tbody>
                        {table
                          .filter((r) => r.age_group === g && r.pool === p)
                          .sort((a, b) => a.pos - b.pos)
                          .map((r) => (
                            <tr key={r.team_id} className="border-t border-[#EDEDED]">
                              <td className="py-2 pr-2 font-semibold text-fp-ink">
                                <span className="mr-2 text-fp-ink-3">{r.pos}</span>
                                {r.team_name}
                              </td>
                              <td className="text-center">{r.played}</td>
                              <td className="text-center">{r.won}</td>
                              <td className="text-center">{r.drawn}</td>
                              <td className="text-center">{r.lost}</td>
                              <td className="text-center">{r.goals_for - r.goals_against > 0 ? '+' : ''}{r.goals_for - r.goals_against}</td>
                              <td className="text-center font-bold text-fp-ink">{r.points}</td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>
                ))}
                {finals.length > 0 && (
                  <div>
                    <p className="mb-1 flex items-center gap-1.5 text-[13px] font-bold uppercase tracking-wide text-fp-ink-3">
                      <Trophy className="h-4 w-4" /> Final positions
                    </p>
                    <ol className="space-y-1">
                      {finals.map((t) => (
                        <li key={t.id} className="flex items-center gap-3 rounded-lg bg-[#F4F4F2] px-3 py-2 text-sm">
                          <span className="w-9 font-bold text-fp-ink">{ordinal(t.final_position || 0)}</span>
                          <span className="flex-1 font-semibold text-fp-ink">{t.team_name}</span>
                          <span
                            className={`rounded-full px-2.5 py-1 text-xs font-bold ${
                              t.division === 1 ? 'bg-primary/10 text-primary' : 'bg-[#E4E4E2] text-fp-ink-2'
                            }`}
                          >
                            Division {t.division}
                          </span>
                        </li>
                      ))}
                    </ol>
                  </div>
                )}
              </section>
            )
          })
        ))}

      <ConfirmDialog
        open={clearOpen}
        onOpenChange={setClearOpen}
        title="Clear all fixtures?"
        description="This removes every classification game, every result and the final positions. Pools stay as drawn."
        confirmLabel="Clear fixtures"
        loading={busy === 'clear'}
        onConfirm={clearFixtures}
      />
    </div>
  )
}

/** One game: tap to enter or fix the score. Placement draws ask who won on penalties. */
function MatchRow({ m, name }: { m: DayMatch; name: Map<string, string> }) {
  const db = useMemo(() => untyped(createClient()), [])
  const router = useRouter()
  const toast = useToast()
  const [editing, setEditing] = useState(false)
  const [home, setHome] = useState(m.home_score?.toString() ?? '')
  const [away, setAway] = useState(m.away_score?.toString() ?? '')
  const [winner, setWinner] = useState<string | null>(m.winner_team_id)
  const [saving, setSaving] = useState(false)

  const homeName = (m.home_team_id && name.get(m.home_team_id)) || m.home_label || 'TBC'
  const awayName = (m.away_team_id && name.get(m.away_team_id)) || m.away_label || 'TBC'
  const known = !!(m.home_team_id && m.away_team_id)
  const level = home !== '' && home === away
  const needsWinner = m.stage === 'placement' && level
  const tag = m.stage === 'pool' ? `${m.age_group} · Pool ${m.pool}` : `${m.age_group} · ${ordinal(m.placement_for || 0)}/${ordinal((m.placement_for || 0) + 1)}`

  async function save() {
    setSaving(true)
    const { data, error } = await db.rpc('league_record_result', {
      p_match_id: m.id,
      p_home: Number(home),
      p_away: Number(away),
      p_winner_team_id: needsWinner ? winner : null,
    })
    setSaving(false)
    if (error) return toast.error(/penalties/.test(error.message) ? 'Pick who won on penalties.' : "Couldn't save. Try again.")
    toast.success(data === 'placement games ready' ? `Score saved. ${m.age_group} placement games are ready.` : 'Score saved')
    setEditing(false)
    router.refresh()
  }

  return (
    <li className="border-b border-[#EDEDED] px-4 py-3 last:border-b-0">
      <button
        type="button"
        disabled={!known}
        onClick={() => setEditing(!editing)}
        className="flex w-full items-center gap-3 text-left disabled:cursor-default"
      >
        <span className="w-12 shrink-0 text-center">
          <span className="block text-[11px] font-bold uppercase text-fp-ink-3">Pitch</span>
          <span className="block font-display text-2xl leading-none text-fp-ink">{m.pitch}</span>
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[12px] font-semibold text-fp-ink-3">{tag}</span>
          <span className={`block truncate text-[15px] font-bold ${m.home_team_id ? 'text-fp-ink' : 'text-fp-ink-3'}`}>
            {homeName}
            {m.status === 'played' && m.winner_team_id === m.home_team_id && m.home_score === m.away_score && ' (pens)'}
          </span>
          <span className={`block truncate text-[15px] font-bold ${m.away_team_id ? 'text-fp-ink' : 'text-fp-ink-3'}`}>
            {awayName}
            {m.status === 'played' && m.winner_team_id === m.away_team_id && m.home_score === m.away_score && ' (pens)'}
          </span>
        </span>
        {m.status === 'played' ? (
          <span className="shrink-0 text-right font-display text-2xl leading-tight text-fp-ink">
            {m.home_score}
            <br />
            {m.away_score}
          </span>
        ) : known ? (
          <span className="shrink-0 rounded-xl bg-primary/10 px-3 py-2 text-sm font-bold text-primary">Score</span>
        ) : null}
      </button>
      {editing && (
        <div className="mt-3 space-y-3 rounded-xl bg-[#F4F4F2] p-3">
          <div className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-2">
            <span className="truncate text-sm font-semibold text-fp-ink">{homeName}</span>
            <input
              aria-label={`${homeName} goals`}
              type="number"
              inputMode="numeric"
              min={0}
              max={99}
              value={home}
              onChange={(e) => setHome(e.target.value)}
              className="h-12 w-16 rounded-xl border border-[#DADADA] bg-white text-center text-xl font-bold text-fp-ink"
            />
            <span className="truncate text-sm font-semibold text-fp-ink">{awayName}</span>
            <input
              aria-label={`${awayName} goals`}
              type="number"
              inputMode="numeric"
              min={0}
              max={99}
              value={away}
              onChange={(e) => setAway(e.target.value)}
              className="h-12 w-16 rounded-xl border border-[#DADADA] bg-white text-center text-xl font-bold text-fp-ink"
            />
          </div>
          {needsWinner && (
            <div className="space-y-1">
              <p className="text-[13px] font-semibold text-fp-ink-2">It&apos;s a draw. Who won on penalties?</p>
              <div className="flex gap-2">
                {[m.home_team_id!, m.away_team_id!].map((id) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setWinner(id)}
                    className={`h-11 flex-1 truncate rounded-xl px-3 text-sm font-bold ${
                      winner === id ? 'bg-fp-ink text-white' : 'border border-[#DADADA] bg-white text-fp-ink'
                    }`}
                  >
                    {name.get(id)}
                  </button>
                ))}
              </div>
            </div>
          )}
          <div className="flex gap-2">
            <button
              type="button"
              disabled={saving || home === '' || away === '' || (needsWinner && !winner)}
              onClick={save}
              className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-primary text-sm font-bold text-white disabled:opacity-40"
            >
              {saving && <Loader2 className="h-4 w-4 animate-spin" />} Save score
            </button>
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="h-11 rounded-xl border border-[#DADADA] bg-white px-4 text-sm font-semibold text-fp-ink"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </li>
  )
}
