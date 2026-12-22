'use client'

import { useState } from 'react'
import { Star } from 'lucide-react'
import { niceDate, niceTime, stageLabel, todaySG, type Game } from '@/lib/league'

export interface PublicGame {
  id: string
  age_group: string
  stage: Game['stage']
  part: number | null
  division: number | null
  pool: string | null
  label: string | null
  match_date: string
  kickoff: string
  pitch: number
  status: Game['status']
  home: string | null
  away: string | null
  home_score: number | null
  away_score: number | null
  winner: 'home' | 'away' | null
  home_potd: string | null
  away_potd: string | null
}

export interface PublicDivisionRow {
  part: number
  age_group: string
  division: number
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

export interface PublicCharacterRow {
  part: number
  age_group: string
  team_name: string
  scores: number
  overall: number
  pos: number
}

export interface PublicPoolRow {
  age_group: string
  pool: string
  pos: number
  team_name: string
}

export interface PublicLeagueData {
  name: string
  age_groups: string[]
  games: PublicGame[]
  divisions: PublicDivisionRow[]
  pools: PublicPoolRow[]
  character: PublicCharacterRow[]
}

type View = 'games' | 'table' | 'character'

/** The league page anyone can open (048): fixtures, results, both tables, Player of the Day. */
export function PublicLeague({ data }: { data: PublicLeagueData }) {
  const groups = data.age_groups.filter((g) => data.games.some((x) => x.age_group === g))
  const [group, setGroup] = useState(groups[0] || data.age_groups[0])
  const [view, setView] = useState<View>('games')
  const games = data.games.filter((g) => g.age_group === group)
  const today = todaySG()
  const upcoming = games.filter((g) => g.status !== 'played' && g.match_date >= today)
  const results = games.filter((g) => g.status === 'played').reverse()
  const parts = Array.from(new Set(data.divisions.filter((d) => d.age_group === group).map((d) => d.part))).sort()
  const latestPart = parts[parts.length - 1]
  const charParts = Array.from(new Set(data.character.filter((c) => c.age_group === group).map((c) => c.part))).sort()

  return (
    <div className="space-y-4">
      <div>
        <h1 className="font-display text-4xl text-fp-ink">{data.name}</h1>
      </div>

      {groups.length > 1 && (
        <div className="flex gap-2 overflow-x-auto">
          {groups.map((g) => (
            <button
              key={g}
              type="button"
              onClick={() => setGroup(g)}
              className={`shrink-0 rounded-full px-4 py-2 text-sm font-bold ${g === group ? 'bg-primary text-white' : 'bg-card text-fp-ink-2'}`}
            >
              {g}
            </button>
          ))}
        </div>
      )}

      <div className="grid grid-cols-3 gap-1 rounded-xl bg-[#EDEDEB] p-1">
        {(
          [
            ['games', 'Games'],
            ['table', 'Table'],
            ['character', 'Character'],
          ] as const
        ).map(([v, label]) => (
          <button
            key={v}
            type="button"
            onClick={() => setView(v)}
            className={`rounded-lg py-2 text-sm font-semibold ${view === v ? 'bg-white text-fp-ink shadow-sm' : 'text-fp-ink-2'}`}
          >
            {label}
          </button>
        ))}
      </div>

      {view === 'games' && (
        <div className="space-y-5">
          {games.length === 0 && <Empty text="No games yet." />}
          {upcoming.length > 0 && (
            <GameList title="Coming up" games={upcoming.slice(0, 30)} />
          )}
          {results.length > 0 && <GameList title="Results" games={results} />}
        </div>
      )}

      {view === 'table' && (
        <div className="space-y-4">
          {latestPart === undefined && <PoolTables rows={data.pools.filter((p) => p.age_group === group)} />}
          {parts
            .slice()
            .reverse()
            .map((part) =>
              [1, 2].map((div) => {
                const rows = data.divisions.filter((d) => d.age_group === group && d.part === part && d.division === div)
                if (!rows.length) return null
                return (
                  <section key={`${part}-${div}`} className="overflow-hidden rounded-card bg-card">
                    <h2 className="px-4 pt-4 text-[15px] font-bold text-fp-ink">
                      Part {part === 2 ? 'II' : 'I'} · Division {div}
                    </h2>
                    <table className="mt-2 w-full text-sm">
                      <thead>
                        <tr className="text-[12px] text-fp-ink-2">
                          <th className="w-8 py-2 pl-4 text-left">#</th>
                          <th className="py-2 text-left">Team</th>
                          <th className="w-8 py-2 text-center">P</th>
                          <th className="w-10 py-2 text-center">GD</th>
                          <th className="w-10 py-2 pr-4 text-right">Pts</th>
                        </tr>
                      </thead>
                      <tbody>
                        {rows.map((r) => (
                          <tr key={r.team_name} className="border-t border-[#EDEDEB]">
                            <td className="py-2.5 pl-4 font-bold text-fp-ink-2">{r.pos}</td>
                            <td className="py-2.5 font-semibold text-fp-ink">{r.team_name}</td>
                            <td className="py-2.5 text-center text-fp-ink-2">{r.played}</td>
                            <td className="py-2.5 text-center text-fp-ink-2">{r.goals_for - r.goals_against}</td>
                            <td className="py-2.5 pr-4 text-right font-bold text-fp-ink">{r.points}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </section>
                )
              })
            )}
          {latestPart === undefined && !data.pools.some((p) => p.age_group === group) && <Empty text="No table yet." />}
        </div>
      )}

      {view === 'character' && (
        <div className="space-y-4">
          <p className="text-sm text-fp-ink-2">
            After every game both coaches and the referee score each team 1 to 5 on respect, fair and safe play, and
            encouraging, not shouting.
          </p>
          {charParts.length === 0 && <Empty text="No character scores yet." />}
          {charParts
            .slice()
            .reverse()
            .map((part) => {
              const rows = data.character.filter((c) => c.age_group === group && c.part === part)
              return (
                <section key={part} className="overflow-hidden rounded-card bg-card">
                  <h2 className="px-4 pt-4 text-[15px] font-bold text-fp-ink">
                    {part === 0 ? 'Classification and finals' : `Part ${part === 2 ? 'II' : 'I'}`}
                  </h2>
                  <ul className="mt-2">
                    {rows.map((r) => (
                      <li key={r.team_name} className="flex items-center gap-3 border-t border-[#EDEDEB] px-4 py-2.5 text-sm">
                        <span className="w-6 font-bold text-fp-ink-2">{r.pos}</span>
                        <span className="flex-1 font-semibold text-fp-ink">{r.team_name}</span>
                        <span className="font-bold text-fp-ink">{Number(r.overall).toFixed(1)}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              )
            })}
        </div>
      )}
    </div>
  )
}

function Empty({ text }: { text: string }) {
  return <div className="rounded-card bg-card p-5 text-[15px] text-fp-ink-2">{text}</div>
}

function PoolTables({ rows }: { rows: PublicPoolRow[] }) {
  const pools = Array.from(new Set(rows.map((r) => r.pool))).sort()
  return (
    <>
      {pools.map((p) => (
        <section key={p} className="rounded-card bg-card p-4">
          <h2 className="text-[15px] font-bold text-fp-ink">Classification · Pool {p}</h2>
          <ol className="mt-2 space-y-1 text-sm">
            {rows
              .filter((r) => r.pool === p)
              .sort((a, b) => a.pos - b.pos)
              .map((r) => (
                <li key={r.team_name} className="flex gap-3">
                  <span className="w-5 font-bold text-fp-ink-2">{r.pos}</span>
                  <span className="font-semibold text-fp-ink">{r.team_name}</span>
                </li>
              ))}
          </ol>
        </section>
      ))}
    </>
  )
}

function GameList({ title, games }: { title: string; games: PublicGame[] }) {
  const days = new Map<string, PublicGame[]>()
  for (const g of games) {
    if (!days.has(g.match_date)) days.set(g.match_date, [])
    days.get(g.match_date)!.push(g)
  }
  return (
    <section className="space-y-2">
      <h2 className="text-[13px] font-bold uppercase tracking-wide text-fp-ink-2">{title}</h2>
      {Array.from(days.entries()).map(([day, list]) => (
        <div key={day} className="overflow-hidden rounded-card bg-card">
          <p className="bg-[#F4F4F2] px-4 py-2 text-[13px] font-semibold text-fp-ink-2">{niceDate(day)}</p>
          <ul>
            {list.map((g) => (
              <li key={g.id} className="border-t border-[#EDEDEB] px-4 py-3 first:border-t-0">
                <p className="text-[12px] text-fp-ink-2">
                  {niceTime(g.kickoff)} · Pitch {g.pitch} · {stageLabel(g)}
                </p>
                <div className="mt-1 grid grid-cols-[1fr_auto_1fr] items-center gap-2 text-[15px]">
                  <span className="font-semibold text-fp-ink">{g.home || 'TBC'}</span>
                  <span className="min-w-[52px] text-center font-display text-xl text-fp-ink">
                    {g.status === 'played' ? `${g.home_score}–${g.away_score}` : 'v'}
                  </span>
                  <span className="text-right font-semibold text-fp-ink">{g.away || 'TBC'}</span>
                </div>
                {(g.home_potd || g.away_potd) && (
                  <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-fp-ink-2">
                    <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-500" />
                    {g.home_potd && <span>{g.home_potd} ({g.home})</span>}
                    {g.away_potd && <span>{g.away_potd} ({g.away})</span>}
                  </p>
                )}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  )
}
