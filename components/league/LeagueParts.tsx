'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { CalendarPlus, Copy, ExternalLink, Loader2, Pencil, Trash2, UserCheck, X } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { untyped } from '@/lib/checkin/db'
import { useToast } from '@/components/ui/toast'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { leagueProblem, niceDate, niceTime, stageLabel } from '@/lib/league'

export interface PartsLeague {
  id: string
  name: string
  age_groups: string[]
  part1_dates: string[]
  part2_dates: string[]
  referee_token: string
}

export interface PartsTeam {
  id: string
  age_group: string
  team_name: string
  division: number | null
  final_position: number | null
  edit_token: string
}

export interface PartsMatch {
  id: string
  age_group: string
  stage: 'division' | 'final'
  part: number | null
  division: number | null
  home_team_id: string
  away_team_id: string
  home_label: string | null
  match_date: string
  kickoff: string
  pitch: number
  status: 'scheduled' | 'played' | 'cancelled'
  home_score: number | null
  away_score: number | null
  referee_name: string | null
  referee_player_id: string | null
}

export interface PartsReport {
  parts: {
    part: number
    games: number
    played: number
    goals: number
    sheets: number
    players_present: number
    different_players: number
    fp_players: number
    character_avg: number | null
    potd_fp: number
  }[]
  character: { team_name: string; age_group: string; part1: number | null; part2: number | null }[]
  referees: { name: string; fp: boolean; games: number }[]
}

const field = 'h-11 w-full rounded-xl border border-[#DADADA] bg-white px-3 text-base text-fp-ink'
const dark = 'inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-fp-ink px-4 text-sm font-bold text-white disabled:opacity-50'
const light = 'inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-[#F4F4F2] px-4 text-sm font-semibold text-fp-ink disabled:opacity-50'

/** Coordinator screen for Part I and Part II (048): match days, fixtures, referees' rota, links, report. */
export function LeagueParts({
  league,
  teams,
  matches,
  report,
  youngRefs,
  origin,
}: {
  league: PartsLeague
  teams: PartsTeam[]
  matches: PartsMatch[]
  report: PartsReport
  youngRefs: { id: string; name: string }[]
  origin: string
}) {
  const db = useMemo(() => untyped(createClient()), [])
  const router = useRouter()
  const toast = useToast()
  const [part, setPart] = useState<1 | 2>(league.part2_dates.length && matches.some((m) => m.part === 1) ? 2 : 1)
  const [dates, setDates] = useState<Record<1 | 2, string[]>>({ 1: league.part1_dates, 2: league.part2_dates })
  const [newDate, setNewDate] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [clearOpen, setClearOpen] = useState(false)
  const [editing, setEditing] = useState<string | null>(null)
  const name = useMemo(() => new Map(teams.map((t) => [t.id, t.team_name])), [teams])
  const hasDivisions = teams.some((t) => t.division)
  const partMatches = matches.filter((m) => m.stage === 'division' && m.part === part)
  const finals = matches.filter((m) => m.stage === 'final')
  const saved = (part === 1 ? league.part1_dates : league.part2_dates).join(',')
  const datesChanged = dates[part].join(',') !== saved

  async function run(key: string, fn: () => PromiseLike<{ data: unknown; error: { message?: string } | null }>, ok: (d: unknown) => string) {
    setBusy(key)
    const { data, error } = await fn()
    setBusy(null)
    if (error) {
      toast.error(leagueProblem(error))
      return false
    }
    toast.success(ok(data))
    router.refresh()
    return true
  }

  function copy(text: string, what: string) {
    navigator.clipboard?.writeText(text).then(
      () => toast.success(`${what} copied`),
      () => toast.error("Couldn't copy. Select the link and copy it.")
    )
  }

  const publicUrl = `${origin}/cfl/l/${league.id}`
  const refUrl = `${origin}/cfl/ref/${league.referee_token}`
  const byDay = partMatches.reduce<Record<string, PartsMatch[]>>((acc, m) => {
    ;(acc[m.match_date] ||= []).push(m)
    return acc
  }, {})

  return (
    <div className="space-y-4">
      <div>
        <p className="text-[13px] font-semibold text-fp-ink-2">{league.name}</p>
        <h1 className="font-display text-4xl text-fp-ink md:text-5xl">Part I and Part II</h1>
        <p className="mt-1 text-[15px] text-fp-ink-2">
          Each division plays home and away against every other team. Pick the match days, make the fixtures, then set
          referees.
        </p>
      </div>

      {/* Links */}
      <section className="space-y-3 rounded-card bg-card p-5">
        <h2 className="text-[17px] font-bold text-fp-ink">Links to share</h2>
        <LinkRow label="League page (anyone)" url={publicUrl} onCopy={() => copy(publicUrl, 'League page link')} open />
        <LinkRow label="Referees (results and character)" url={refUrl} onCopy={() => copy(refUrl, 'Referees link')} />
        <details className="rounded-xl bg-[#F4F4F2] px-3 py-2">
          <summary className="cursor-pointer text-sm font-semibold text-fp-ink">Team manager links ({teams.length})</summary>
          <p className="mt-2 text-[13px] text-fp-ink-2">
            Each manager already got their link when they registered. Copy it again here if they lose it. Their link shows
            their games: team sheet, character score and Player of the Day.
          </p>
          <ul className="mt-2 divide-y divide-[#E4E4E2]">
            {teams.map((t) => (
              <li key={t.id} className="flex items-center gap-2 py-2">
                <span className="flex-1 text-sm text-fp-ink">
                  {t.team_name} <span className="text-fp-ink-2">· {t.age_group}</span>
                </span>
                <button type="button" className="rounded-lg px-2 py-1 text-[13px] font-semibold text-fp-ink" onClick={() => copy(`${origin}/cfl/team/${t.edit_token}`, `${t.team_name} link`)}>
                  <Copy className="mr-1 inline h-3.5 w-3.5" />
                  Copy
                </button>
              </li>
            ))}
          </ul>
        </details>
        <button
          type="button"
          className={light}
          disabled={busy === 'link'}
          onClick={() =>
            run('link', () => db.rpc('league_link_fp_players', { p_league_id: league.id }), (n) =>
              n ? `${n} FootballPlus players found in squads` : 'No new FootballPlus players found'
            )
          }
        >
          {busy === 'link' ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserCheck className="h-4 w-4" />}
          Find FootballPlus players in squads
        </button>
        <p className="text-[13px] text-fp-ink-2">
          Matches first name, last initial and year of birth, so their Player of the Day points reach their app.
        </p>
      </section>

      <Link href="/league/matchday" className="flex min-h-[56px] items-center justify-center rounded-card bg-primary px-5 text-base font-bold text-white">
        Open match day
      </Link>

      {/* Part switch */}
      <div className="grid grid-cols-2 gap-1 rounded-xl bg-[#EDEDEB] p-1">
        {([1, 2] as const).map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => setPart(p)}
            className={`rounded-lg py-2.5 text-sm font-bold ${part === p ? 'bg-white text-fp-ink shadow-sm' : 'text-fp-ink-2'}`}
          >
            Part {p === 1 ? 'I' : 'II'}
          </button>
        ))}
      </div>

      {/* Dates */}
      <section className="space-y-3 rounded-card bg-card p-5">
        <h2 className="text-[17px] font-bold text-fp-ink">Part {part === 1 ? 'I' : 'II'} match days</h2>
        {dates[part].length === 0 && <p className="text-sm text-fp-ink-2">No match days yet. With 4 teams a division there are 6 rounds; 3 match days means 2 games each per day.</p>}
        <div className="flex flex-wrap gap-2">
          {dates[part].map((d) => (
            <span key={d} className="inline-flex items-center gap-1 rounded-full bg-[#F4F4F2] py-1.5 pl-3 pr-1.5 text-sm font-semibold text-fp-ink">
              {niceDate(d)}
              <button
                type="button"
                aria-label={`Remove ${d}`}
                disabled={partMatches.length > 0}
                onClick={() => setDates((s) => ({ ...s, [part]: s[part].filter((x) => x !== d) }))}
                className="rounded-full p-1 text-fp-ink-2 hover:bg-white disabled:hidden"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </span>
          ))}
        </div>
        {partMatches.length === 0 && (
          <div className="flex gap-2">
            <input type="date" value={newDate} onChange={(e) => setNewDate(e.target.value)} className={field} />
            <button
              type="button"
              className={light}
              disabled={!newDate}
              onClick={() => {
                setDates((s) => ({ ...s, [part]: Array.from(new Set([...s[part], newDate])).sort() }))
                setNewDate('')
              }}
            >
              <CalendarPlus className="h-4 w-4" /> Add
            </button>
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          {datesChanged && (
            <button
              type="button"
              className={dark}
              disabled={busy === 'dates'}
              onClick={() =>
                run('dates', () => db.rpc('league_set_part_dates', { p_league_id: league.id, p_part: part, p_dates: dates[part] }), (n) => `${n} match days saved`)
              }
            >
              {busy === 'dates' && <Loader2 className="h-4 w-4 animate-spin" />} Save match days
            </button>
          )}
          {!datesChanged && partMatches.length === 0 && (
            <button
              type="button"
              className={dark}
              disabled={busy === 'make' || !hasDivisions || dates[part].length === 0}
              onClick={() => run('make', () => db.rpc('league_make_part', { p_league_id: league.id, p_part: part }), (n) => `${n} games made`)}
            >
              {busy === 'make' && <Loader2 className="h-4 w-4 animate-spin" />} Make Part {part === 1 ? 'I' : 'II'} fixtures
            </button>
          )}
          {partMatches.length > 0 && (
            <button type="button" className={light} onClick={() => setClearOpen(true)}>
              <Trash2 className="h-4 w-4" /> Clear fixtures
            </button>
          )}
        </div>
        {!hasDivisions && <p className="text-[13px] text-fp-ink-2">Finish the classification round first: it puts each team in Division 1 or 2.</p>}
      </section>

      {/* Fixtures and rota */}
      {partMatches.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-[17px] font-bold text-fp-ink">Fixtures and referees</h2>
          {Object.entries(byDay).map(([day, list]) => (
            <div key={day} className="overflow-hidden rounded-card bg-card">
              <p className="bg-[#F4F4F2] px-4 py-2 text-[13px] font-semibold text-fp-ink-2">
                {niceDate(day)} · {list.filter((m) => !m.referee_name).length ? `${list.filter((m) => !m.referee_name).length} without a referee` : 'all games have a referee'}
              </p>
              <ul>
                {list.map((m) => (
                  <MatchRow
                    key={m.id}
                    m={m}
                    name={name}
                    youngRefs={youngRefs}
                    editing={editing === m.id}
                    onEdit={() => setEditing(editing === m.id ? null : m.id)}
                    onSaved={() => {
                      setEditing(null)
                      router.refresh()
                    }}
                  />
                ))}
              </ul>
            </div>
          ))}
        </section>
      )}

      {/* Finals */}
      <AddFinal league={league} teams={teams} finals={finals} name={name} onSaved={() => router.refresh()} />

      {/* Report */}
      <Report report={report} />

      <ConfirmDialog
        open={clearOpen}
        onOpenChange={setClearOpen}
        title={`Clear Part ${part === 1 ? 'I' : 'II'} fixtures?`}
        description="All games in this Part are removed so you can change the match days and make them again. This only works before any result or team sheet is entered."
        confirmLabel="Clear fixtures"
        loading={busy === 'clear'}
        onConfirm={async () => {
          await run('clear', () => db.rpc('league_clear_part', { p_league_id: league.id, p_part: part }), (n) => `${n} games cleared`)
          setClearOpen(false)
        }}
      />
    </div>
  )
}

function LinkRow({ label, url, onCopy, open }: { label: string; url: string; onCopy: () => void; open?: boolean }) {
  return (
    <div className="space-y-1">
      <p className="text-[13px] font-semibold text-fp-ink-2">{label}</p>
      <div className="flex items-center gap-2">
        <span className="min-w-0 flex-1 truncate rounded-xl bg-[#F4F4F2] px-3 py-2.5 text-sm font-semibold text-fp-ink">{url}</span>
        <button type="button" onClick={onCopy} className={light} aria-label={`Copy ${label}`}>
          <Copy className="h-4 w-4" />
        </button>
        {open && (
          <a href={url} target="_blank" rel="noreferrer" className={light} aria-label="Open league page">
            <ExternalLink className="h-4 w-4" />
          </a>
        )}
      </div>
    </div>
  )
}

function MatchRow({
  m,
  name,
  youngRefs,
  editing,
  onEdit,
  onSaved,
}: {
  m: PartsMatch
  name: Map<string, string>
  youngRefs: { id: string; name: string }[]
  editing: boolean
  onEdit: () => void
  onSaved: () => void
}) {
  const db = useMemo(() => untyped(createClient()), [])
  const toast = useToast()
  const [date, setDate] = useState(m.match_date)
  const [time, setTime] = useState(m.kickoff.slice(0, 5))
  const [pitch, setPitch] = useState(String(m.pitch))
  const [ref, setRef] = useState(m.referee_name || '')
  const [refPlayer, setRefPlayer] = useState(m.referee_player_id || '')
  const [busy, setBusy] = useState(false)

  async function save() {
    setBusy(true)
    const { error } = await db.rpc('league_update_match', {
      p_match_id: m.id,
      p_date: date,
      p_kickoff: time,
      p_pitch: Number(pitch),
      p_referee_name: ref,
      p_referee_player_id: refPlayer || null,
    })
    setBusy(false)
    if (error) return toast.error(leagueProblem(error))
    toast.success('Game updated')
    onSaved()
  }

  return (
    <li className="border-t border-[#EDEDEB] px-4 py-3 first:border-t-0">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-[12px] text-fp-ink-2">
            {niceTime(m.kickoff)} · Pitch {m.pitch} · {m.age_group} · {stageLabel({ ...m, label: m.home_label })}
          </p>
          <p className="text-[15px] font-semibold text-fp-ink">
            {name.get(m.home_team_id)} {m.status === 'played' ? `${m.home_score}–${m.away_score}` : 'v'} {name.get(m.away_team_id)}
          </p>
          <p className={`text-[13px] ${m.referee_name ? 'text-fp-ink-2' : 'font-semibold text-primary'}`}>
            Referee: {m.referee_name || 'not set'}
          </p>
        </div>
        <button type="button" onClick={onEdit} className="rounded-lg p-2 text-fp-ink-2 hover:bg-[#F4F4F2]" aria-label="Change game">
          <Pencil className="h-4 w-4" />
        </button>
      </div>
      {editing && (
        <div className="mt-3 grid grid-cols-2 gap-2 rounded-xl bg-[#FAFAF8] p-3">
          <label className="col-span-2 space-y-1">
            <span className="text-[12px] font-semibold text-fp-ink-2">Referee</span>
            <input value={ref} onChange={(e) => setRef(e.target.value)} maxLength={80} placeholder="Name" className={field} />
          </label>
          {youngRefs.length > 0 && (
            <label className="col-span-2 space-y-1">
              <span className="text-[12px] font-semibold text-fp-ink-2">FootballPlus young referee (optional)</span>
              <select
                value={refPlayer}
                onChange={(e) => {
                  setRefPlayer(e.target.value)
                  const p = youngRefs.find((y) => y.id === e.target.value)
                  if (p) setRef(p.name)
                }}
                className={field}
              >
                <option value="">Not a FootballPlus player</option>
                {youngRefs.map((y) => (
                  <option key={y.id} value={y.id}>
                    {y.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="col-span-2 space-y-1">
            <span className="text-[12px] font-semibold text-fp-ink-2">Date</span>
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={field} />
          </label>
          <label className="space-y-1">
            <span className="text-[12px] font-semibold text-fp-ink-2">Kick-off</span>
            <input type="time" value={time} onChange={(e) => setTime(e.target.value)} className={field} />
          </label>
          <label className="space-y-1">
            <span className="text-[12px] font-semibold text-fp-ink-2">Pitch</span>
            <input inputMode="numeric" value={pitch} onChange={(e) => setPitch(e.target.value.replace(/\D/g, '').slice(0, 2))} className={field} />
          </label>
          <button type="button" onClick={save} disabled={busy} className={`${dark} col-span-2`}>
            {busy && <Loader2 className="h-4 w-4 animate-spin" />} Save
          </button>
        </div>
      )}
    </li>
  )
}

function AddFinal({
  league,
  teams,
  finals,
  name,
  onSaved,
}: {
  league: PartsLeague
  teams: PartsTeam[]
  finals: PartsMatch[]
  name: Map<string, string>
  onSaved: () => void
}) {
  const db = useMemo(() => untyped(createClient()), [])
  const toast = useToast()
  const [group, setGroup] = useState(league.age_groups[0])
  const [home, setHome] = useState('')
  const [away, setAway] = useState('')
  const [date, setDate] = useState('')
  const [time, setTime] = useState('14:00')
  const [pitch, setPitch] = useState('1')
  const [label, setLabel] = useState('Final')
  const [busy, setBusy] = useState(false)
  const inGroup = teams.filter((t) => t.age_group === group)

  async function add() {
    setBusy(true)
    const { error } = await db.rpc('league_add_final', {
      p_league_id: league.id,
      p_home: home,
      p_away: away,
      p_date: date,
      p_kickoff: time,
      p_pitch: Number(pitch) || 1,
      p_label: label,
    })
    setBusy(false)
    if (error) return toast.error(leagueProblem(error))
    toast.success('Game added')
    setHome('')
    setAway('')
    onSaved()
  }

  return (
    <section className="space-y-3 rounded-card bg-card p-5">
      <h2 className="text-[17px] font-bold text-fp-ink">Finals days</h2>
      <p className="text-sm text-fp-ink-2">Add each finals game by hand once you know who is in it. A draw needs a winner on penalties.</p>
      {finals.length > 0 && (
        <ul className="divide-y divide-[#EDEDEB] rounded-xl bg-[#F4F4F2]">
          {finals.map((f) => (
            <li key={f.id} className="px-3 py-2 text-sm">
              <span className="font-semibold text-fp-ink">
                {f.home_label || 'Final'} · {f.age_group}
              </span>
              <span className="block text-fp-ink-2">
                {niceDate(f.match_date)} {niceTime(f.kickoff)} · {name.get(f.home_team_id)}{' '}
                {f.status === 'played' ? `${f.home_score}–${f.away_score}` : 'v'} {name.get(f.away_team_id)}
              </span>
            </li>
          ))}
        </ul>
      )}
      <div className="grid grid-cols-2 gap-2">
        <select value={group} onChange={(e) => (setGroup(e.target.value), setHome(''), setAway(''))} className={field}>
          {league.age_groups.map((g) => (
            <option key={g}>{g}</option>
          ))}
        </select>
        <input value={label} onChange={(e) => setLabel(e.target.value)} maxLength={60} placeholder="Division 1 final" className={field} />
        <select value={home} onChange={(e) => setHome(e.target.value)} className={field}>
          <option value="">Home team</option>
          {inGroup.map((t) => (
            <option key={t.id} value={t.id}>
              {t.team_name}
            </option>
          ))}
        </select>
        <select value={away} onChange={(e) => setAway(e.target.value)} className={field}>
          <option value="">Away team</option>
          {inGroup.map((t) => (
            <option key={t.id} value={t.id}>
              {t.team_name}
            </option>
          ))}
        </select>
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={field} />
        <div className="grid grid-cols-2 gap-2">
          <input type="time" value={time} onChange={(e) => setTime(e.target.value)} className={field} />
          <input inputMode="numeric" value={pitch} onChange={(e) => setPitch(e.target.value.replace(/\D/g, '').slice(0, 2))} aria-label="Pitch" className={field} />
        </div>
      </div>
      <button type="button" onClick={add} disabled={busy || !home || !away || !date} className={dark}>
        {busy && <Loader2 className="h-4 w-4 animate-spin" />} Add game
      </button>
    </section>
  )
}

function Report({ report }: { report: PartsReport }) {
  if (!report.parts.length) return null
  return (
    <section className="space-y-4 rounded-card bg-card p-5">
      <h2 className="text-[17px] font-bold text-fp-ink">End-of-Part report</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        {report.parts.map((p) => (
          <div key={p.part} className="rounded-xl bg-[#F4F4F2] p-4">
            <p className="font-display text-2xl text-fp-ink">Part {p.part === 2 ? 'II' : 'I'}</p>
            <dl className="mt-2 grid grid-cols-2 gap-y-1 text-sm">
              <dt className="text-fp-ink-2">Games played</dt>
              <dd className="text-right font-semibold text-fp-ink">
                {p.played} of {p.games}
              </dd>
              <dt className="text-fp-ink-2">Team sheets in</dt>
              <dd className="text-right font-semibold text-fp-ink">{p.sheets}</dd>
              <dt className="text-fp-ink-2">Player attendances</dt>
              <dd className="text-right font-semibold text-fp-ink">{p.players_present}</dd>
              <dt className="text-fp-ink-2">Different players</dt>
              <dd className="text-right font-semibold text-fp-ink">{p.different_players}</dd>
              <dt className="text-fp-ink-2">FootballPlus players</dt>
              <dd className="text-right font-semibold text-fp-ink">{p.fp_players}</dd>
              <dt className="text-fp-ink-2">Average character score</dt>
              <dd className="text-right font-semibold text-fp-ink">{p.character_avg ?? '–'}</dd>
              <dt className="text-fp-ink-2">Goals</dt>
              <dd className="text-right font-semibold text-fp-ink">{p.goals}</dd>
            </dl>
          </div>
        ))}
      </div>
      {report.character.length > 0 && (
        <div>
          <h3 className="text-[15px] font-bold text-fp-ink">Character score, Part I to Part II</h3>
          <table className="mt-2 w-full text-sm">
            <thead>
              <tr className="text-[12px] text-fp-ink-2">
                <th className="py-1 text-left">Team</th>
                <th className="py-1 text-right">Part I</th>
                <th className="py-1 text-right">Part II</th>
                <th className="py-1 text-right">Change</th>
              </tr>
            </thead>
            <tbody>
              {report.character.map((c) => (
                <tr key={`${c.age_group}-${c.team_name}`} className="border-t border-[#EDEDEB]">
                  <td className="py-1.5 text-fp-ink">
                    {c.team_name} <span className="text-fp-ink-2">· {c.age_group}</span>
                  </td>
                  <td className="py-1.5 text-right">{c.part1 ?? '–'}</td>
                  <td className="py-1.5 text-right">{c.part2 ?? '–'}</td>
                  <td className="py-1.5 text-right font-semibold">
                    {c.part1 != null && c.part2 != null ? (Number(c.part2) - Number(c.part1)).toFixed(2) : '–'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {report.referees.length > 0 && (
        <div>
          <h3 className="text-[15px] font-bold text-fp-ink">Referees and the games they ran</h3>
          <ul className="mt-2 space-y-1 text-sm">
            {report.referees.map((r) => (
              <li key={r.name} className="flex justify-between">
                <span className="text-fp-ink">
                  {r.name}
                  {r.fp && <span className="ml-2 rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-bold text-primary">Young referee</span>}
                </span>
                <span className="font-semibold text-fp-ink">{r.games}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}
