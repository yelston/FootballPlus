'use client'

import { useMemo, useState } from 'react'
import { Check, Loader2, Star } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { untyped } from '@/lib/checkin/db'
import {
  CHARACTER_QUESTIONS,
  SCORER_LABEL,
  leagueProblem,
  niceTime,
  stageLabel,
  type Game,
  type GameCharacter,
} from '@/lib/league'

type Section = 'sheet' | 'result' | 'character' | 'potd'

const SECTION_LABEL: Record<Section, string> = {
  sheet: 'Team sheet',
  result: 'Result',
  character: 'Character',
  potd: 'Player of the Day',
}

const btn =
  'flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary text-[15px] font-bold text-white hover:bg-fp-red-dark disabled:opacity-60'

/**
 * One league game on match day (048). What shows depends on who is looking:
 * admin (everything), referee (result + character for both teams), home/away team manager
 * (own team sheet, character score and Player of the Day for the other team).
 * token is the referee or team link; null for a signed-in admin.
 */
export function GameCard({ game, token, onSaved }: { game: Game; token: string | null; onSaved: () => void }) {
  const me = game.me
  const sections: Section[] =
    me === 'admin'
      ? ['sheet', 'result', 'character', 'potd']
      : me === 'referee'
        ? ['result', 'character']
        : ['sheet', 'character', 'potd']
  const [open, setOpen] = useState<Section | null>(null)
  const played = game.status === 'played'
  const myTeam = me === 'home' ? game.home : me === 'away' ? game.away : null
  const otherTeam = me === 'home' ? game.away : me === 'away' ? game.home : null

  function done(section: Section): boolean {
    const onSheet = (teamId: string) => game.squads.some((p) => p.team_id === teamId && p.present)
    const scored = (teamId: string, scorer: GameCharacter['scorer']) =>
      game.character.some((c) => c.rated_team_id === teamId && c.scorer === scorer)
    switch (section) {
      case 'sheet':
        return myTeam ? onSheet(myTeam.id) : onSheet(game.home.id) && onSheet(game.away.id)
      case 'result':
        return played
      case 'character':
        if (me === 'home') return scored(game.away.id, 'home_coach')
        if (me === 'away') return scored(game.home.id, 'away_coach')
        if (me === 'referee') return scored(game.home.id, 'referee') && scored(game.away.id, 'referee')
        return game.character.length >= 4
      case 'potd':
        if (me === 'home') return !!game.away.potd
        if (me === 'away') return !!game.home.potd
        return !!game.home.potd && !!game.away.potd
    }
  }

  return (
    <article className="overflow-hidden rounded-card bg-card">
      <div className="p-4">
        <p className="text-[13px] font-semibold text-fp-ink-2">
          {niceTime(game.kickoff)} · Pitch {game.pitch} · {game.age_group} · {stageLabel(game)}
        </p>
        <div className="mt-2 grid grid-cols-[1fr_auto_1fr] items-center gap-2">
          <p className={`text-[17px] font-bold leading-tight text-fp-ink ${me === 'home' ? 'underline decoration-primary decoration-2 underline-offset-4' : ''}`}>
            {game.home.name}
          </p>
          <p className="min-w-[64px] rounded-lg bg-[#F4F4F2] px-2 py-1 text-center font-display text-2xl text-fp-ink">
            {played ? `${game.home_score}–${game.away_score}` : 'v'}
          </p>
          <p className={`text-right text-[17px] font-bold leading-tight text-fp-ink ${me === 'away' ? 'underline decoration-primary decoration-2 underline-offset-4' : ''}`}>
            {game.away.name}
          </p>
        </div>
        {game.referee_name && <p className="mt-2 text-[13px] text-fp-ink-2">Referee: {game.referee_name}</p>}
      </div>

      <div className="grid border-t border-[#EDEDEB]" style={{ gridTemplateColumns: `repeat(${sections.length}, minmax(0, 1fr))` }}>
        {sections.map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => setOpen(open === s ? null : s)}
            className={`flex min-h-[52px] flex-col items-center justify-center gap-0.5 px-1 text-[12px] font-semibold leading-tight ${
              open === s ? 'bg-fp-ink text-white' : 'text-fp-ink-2 hover:bg-[#F4F4F2]'
            }`}
          >
            {done(s) ? <Check className={`h-4 w-4 ${open === s ? 'text-white' : 'text-status-present'}`} /> : <span className="h-4" />}
            {SECTION_LABEL[s]}
          </button>
        ))}
      </div>

      {open && (
        <div className="border-t border-[#EDEDEB] bg-[#FAFAF8] p-4">
          {open === 'sheet' && <SheetPanel game={game} token={token} onSaved={onSaved} />}
          {open === 'result' && <ResultPanel game={game} token={token} onSaved={onSaved} />}
          {open === 'character' && <CharacterPanel game={game} token={token} onSaved={onSaved} />}
          {open === 'potd' && <PotdPanel game={game} token={token} onSaved={onSaved} otherTeam={otherTeam} />}
        </div>
      )}
    </article>
  )
}

function Msg({ msg }: { msg: { ok: boolean; text: string } | null }) {
  if (!msg) return null
  return (
    <p
      className={`rounded-xl px-3 py-2 text-sm font-semibold ${msg.ok ? 'bg-status-present/10 text-status-present' : 'bg-status-absent-bg text-status-absent'}`}
    >
      {msg.text}
    </p>
  )
}

function TeamSwitch({ game, value, onChange }: { game: Game; value: string; onChange: (id: string) => void }) {
  return (
    <div className="grid grid-cols-2 gap-1 rounded-xl bg-[#EDEDEB] p-1">
      {[game.home, game.away].map((t) => (
        <button
          key={t.id}
          type="button"
          onClick={() => onChange(t.id)}
          className={`truncate rounded-lg px-2 py-2 text-sm font-semibold ${value === t.id ? 'bg-white text-fp-ink shadow-sm' : 'text-fp-ink-2'}`}
        >
          {t.name}
        </button>
      ))}
    </div>
  )
}

function SheetPanel({ game, token, onSaved }: { game: Game; token: string | null; onSaved: () => void }) {
  const db = useMemo(() => untyped(createClient()), [])
  const fixedTeam = game.me === 'home' ? game.home.id : game.me === 'away' ? game.away.id : null
  const [team, setTeam] = useState(fixedTeam || game.home.id)
  const squad = game.squads.filter((p) => p.team_id === team)
  const [ticked, setTicked] = useState<Set<string>>(() => new Set(game.squads.filter((p) => p.present).map((p) => p.id)))
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const count = squad.filter((p) => ticked.has(p.id)).length

  function toggle(id: string) {
    setMsg(null)
    setTicked((s) => {
      const n = new Set(s)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })
  }

  async function save() {
    setBusy(true)
    const { data, error } = await db.rpc('league_save_sheet', {
      p_match_id: game.id,
      p_team_id: team,
      p_players: squad.filter((p) => ticked.has(p.id)).map((p) => p.id),
      p_token: token,
    })
    setBusy(false)
    if (error) return setMsg({ ok: false, text: leagueProblem(error) })
    setMsg({ ok: true, text: `Saved · ${data} present` })
    onSaved()
  }

  return (
    <div className="space-y-3">
      {!fixedTeam && <TeamSwitch game={game} value={team} onChange={setTeam} />}
      <p className="text-sm text-fp-ink-2">Tick everyone who is here before kick-off.</p>
      {squad.length === 0 ? (
        <p className="text-sm text-fp-ink-2">No squad on file for this team.</p>
      ) : (
        <ul className="divide-y divide-[#EDEDEB] rounded-xl bg-white">
          {squad.map((p) => (
            <li key={p.id}>
              <button type="button" onClick={() => toggle(p.id)} className="flex min-h-[48px] w-full items-center gap-3 px-3 text-left">
                <span
                  className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md border-2 ${
                    ticked.has(p.id) ? 'border-status-present bg-status-present text-white' : 'border-[#CFCFCF]'
                  }`}
                >
                  {ticked.has(p.id) && <Check className="h-4 w-4" />}
                </span>
                <span className="flex-1 text-[15px] font-semibold text-fp-ink">{p.name}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <Msg msg={msg} />
      <button type="button" onClick={save} disabled={busy} className={btn}>
        {busy && <Loader2 className="h-5 w-5 animate-spin" />} Save team sheet · {count} here
      </button>
    </div>
  )
}

function ResultPanel({ game, token, onSaved }: { game: Game; token: string | null; onSaved: () => void }) {
  const db = useMemo(() => untyped(createClient()), [])
  const [home, setHome] = useState(game.home_score?.toString() ?? '')
  const [away, setAway] = useState(game.away_score?.toString() ?? '')
  const [winner, setWinner] = useState(game.winner_team_id || '')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const needsWinner = (game.stage === 'placement' || game.stage === 'final') && home !== '' && home === away

  async function save() {
    setBusy(true)
    const args = { p_match_id: game.id, p_home: Number(home), p_away: Number(away), p_winner_team_id: needsWinner ? winner || null : null }
    const { error } = token
      ? await db.rpc('league_ref_result', { p_token: token, ...args })
      : await db.rpc('league_record_result', args)
    setBusy(false)
    if (error) return setMsg({ ok: false, text: leagueProblem(error) })
    setMsg({ ok: true, text: 'Result saved' })
    onSaved()
  }

  const box = 'h-16 w-full rounded-xl border border-[#DADADA] bg-white text-center font-display text-4xl text-fp-ink'
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <label className="space-y-1">
          <span className="block truncate text-[13px] font-semibold text-fp-ink-2">{game.home.name}</span>
          <input inputMode="numeric" pattern="[0-9]*" value={home} onChange={(e) => setHome(e.target.value.replace(/\D/g, '').slice(0, 2))} className={box} />
        </label>
        <label className="space-y-1">
          <span className="block truncate text-[13px] font-semibold text-fp-ink-2">{game.away.name}</span>
          <input inputMode="numeric" pattern="[0-9]*" value={away} onChange={(e) => setAway(e.target.value.replace(/\D/g, '').slice(0, 2))} className={box} />
        </label>
      </div>
      {needsWinner && (
        <div className="space-y-1">
          <p className="text-[13px] font-semibold text-fp-ink-2">Who won on penalties?</p>
          <TeamSwitch game={game} value={winner} onChange={setWinner} />
        </div>
      )}
      <Msg msg={msg} />
      <button type="button" onClick={save} disabled={busy || home === '' || away === ''} className={btn}>
        {busy && <Loader2 className="h-5 w-5 animate-spin" />} {game.status === 'played' ? 'Change result' : 'Save result'}
      </button>
    </div>
  )
}

function CharacterPanel({ game, token, onSaved }: { game: Game; token: string | null; onSaved: () => void }) {
  const db = useMemo(() => untyped(createClient()), [])
  // Who is scoring and which team they score.
  const fixed: { scorer: GameCharacter['scorer']; team: string } | null =
    game.me === 'home'
      ? { scorer: 'home_coach', team: game.away.id }
      : game.me === 'away'
        ? { scorer: 'away_coach', team: game.home.id }
        : null
  const [scorer, setScorer] = useState<GameCharacter['scorer']>(fixed?.scorer || 'referee')
  const [team, setTeam] = useState(fixed?.team || game.home.id)
  const existing = game.character.find((c) => c.scorer === scorer && c.rated_team_id === team)
  const [answers, setAnswers] = useState<Record<string, Record<string, number>>>(() => {
    const init: Record<string, Record<string, number>> = {}
    for (const c of game.character) init[`${c.scorer}:${c.rated_team_id}`] = { respect: c.respect, fair_play: c.fair_play, encouraging: c.encouraging }
    return init
  })
  const key = `${scorer}:${team}`
  const current = answers[key] || {}
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const teamName = team === game.home.id ? game.home.name : game.away.name

  // A coach always scores the other team; an admin picking a coach gets that coach's other team.
  function pickScorer(s: GameCharacter['scorer']) {
    setScorer(s)
    setMsg(null)
    if (s === 'home_coach') setTeam(game.away.id)
    if (s === 'away_coach') setTeam(game.home.id)
  }

  async function save() {
    setBusy(true)
    const { error } = await db.rpc('league_save_character', {
      p_match_id: game.id,
      p_rated_team_id: team,
      p_scorer: scorer,
      p_respect: current.respect,
      p_fair_play: current.fair_play,
      p_encouraging: current.encouraging,
      p_token: token,
    })
    setBusy(false)
    if (error) return setMsg({ ok: false, text: leagueProblem(error) })
    setMsg({ ok: true, text: `Saved for ${teamName}` })
    onSaved()
  }

  return (
    <div className="space-y-3">
      {game.me === 'admin' && (
        <div className="grid grid-cols-3 gap-1 rounded-xl bg-[#EDEDEB] p-1">
          {(['home_coach', 'away_coach', 'referee'] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => pickScorer(s)}
              className={`rounded-lg px-1 py-2 text-[13px] font-semibold ${scorer === s ? 'bg-white text-fp-ink shadow-sm' : 'text-fp-ink-2'}`}
            >
              {SCORER_LABEL[s]}
            </button>
          ))}
        </div>
      )}
      {!fixed && scorer === 'referee' && <TeamSwitch game={game} value={team} onChange={(t) => (setTeam(t), setMsg(null))} />}
      <p className="text-sm text-fp-ink-2">
        How did <b className="text-fp-ink">{teamName}</b> do? 1 is poor, 5 is excellent.
        {existing && ' Already saved: change any answer and save again.'}
      </p>
      {CHARACTER_QUESTIONS.map((q) => (
        <div key={q.key} className="space-y-1">
          <p className="text-[15px] font-semibold text-fp-ink">{q.label}</p>
          <div className="grid grid-cols-5 gap-1.5">
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => {
                  setMsg(null)
                  setAnswers((a) => ({ ...a, [key]: { ...a[key], [q.key]: n } }))
                }}
                className={`h-12 rounded-xl text-lg font-bold ${current[q.key] === n ? 'bg-fp-ink text-white' : 'bg-white text-fp-ink ring-1 ring-[#DADADA]'}`}
              >
                {n}
              </button>
            ))}
          </div>
        </div>
      ))}
      <Msg msg={msg} />
      <button
        type="button"
        onClick={save}
        disabled={busy || !current.respect || !current.fair_play || !current.encouraging}
        className={btn}
      >
        {busy && <Loader2 className="h-5 w-5 animate-spin" />} Save character score
      </button>
    </div>
  )
}

function PotdPanel({
  game,
  token,
  onSaved,
  otherTeam,
}: {
  game: Game
  token: string | null
  onSaved: () => void
  otherTeam: Game['home'] | null
}) {
  const db = useMemo(() => untyped(createClient()), [])
  const [team, setTeam] = useState(otherTeam?.id || game.home.id)
  const current = team === game.home.id ? game.home.potd : game.away.potd
  const [picked, setPicked] = useState<Record<string, string | null>>({ [game.home.id]: game.home.potd, [game.away.id]: game.away.potd })
  const squad = game.squads.filter((p) => p.team_id === team)
  const onSheet = squad.filter((p) => p.present)
  const choices = onSheet.length ? onSheet : squad
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const teamName = team === game.home.id ? game.home.name : game.away.name

  async function save() {
    setBusy(true)
    const { error } = await db.rpc('league_pick_potd', {
      p_match_id: game.id,
      p_team_id: team,
      p_league_player_id: picked[team] || null,
      p_token: token,
    })
    setBusy(false)
    if (error) return setMsg({ ok: false, text: leagueProblem(error) })
    setMsg({ ok: true, text: picked[team] ? 'Player of the Day saved' : 'Pick cleared' })
    onSaved()
  }

  return (
    <div className="space-y-3">
      {!otherTeam && <TeamSwitch game={game} value={team} onChange={(t) => (setTeam(t), setMsg(null))} />}
      <p className="text-sm text-fp-ink-2">
        Pick one player from <b className="text-fp-ink">{teamName}</b> for skill, sportsmanship and respect.
        {!onSheet.length && squad.length > 0 && ' Their team sheet is empty, so the whole squad shows.'}
      </p>
      {choices.length === 0 ? (
        <p className="text-sm text-fp-ink-2">No squad on file for this team.</p>
      ) : (
        <ul className="divide-y divide-[#EDEDEB] rounded-xl bg-white">
          {choices.map((p) => (
            <li key={p.id}>
              <button
                type="button"
                onClick={() => {
                  setMsg(null)
                  setPicked((s) => ({ ...s, [team]: s[team] === p.id ? null : p.id }))
                }}
                className="flex min-h-[48px] w-full items-center gap-3 px-3 text-left"
              >
                <Star className={`h-5 w-5 shrink-0 ${picked[team] === p.id ? 'fill-amber-400 text-amber-500' : 'text-[#CFCFCF]'}`} />
                <span className="flex-1 text-[15px] font-semibold text-fp-ink">{p.name}</span>
                {game.me === 'admin' && p.fp && <span className="text-[12px] font-semibold text-fp-ink-2">FootballPlus</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
      <Msg msg={msg} />
      <button type="button" onClick={save} disabled={busy || (picked[team] || null) === (current || null)} className={btn}>
        {busy && <Loader2 className="h-5 w-5 animate-spin" />} Save Player of the Day
      </button>
    </div>
  )
}
