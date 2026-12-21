'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { untyped } from '@/lib/checkin/db'
import { GameCard } from '@/components/league/GameCard'
import { niceDate, type Game } from '@/lib/league'

interface TeamGames {
  team_id: string
  team_name: string
  games: Game[]
}

/** A team manager's match days, shown on their private team link (048). */
export function TeamMatchDays({ token }: { token: string }) {
  const db = useMemo(() => untyped(createClient()), [])
  const [data, setData] = useState<TeamGames | null | 'none'>(null)

  const load = useCallback(() => {
    db.rpc('league_team_games', { p_token: token }).then(({ data }) => setData((data as TeamGames | null) || 'none'))
  }, [db, token])
  useEffect(load, [load])

  if (data === null || data === 'none' || data.games.length === 0) return null
  const byDay = groupByDay(data.games)

  return (
    <section className="space-y-3">
      <h2 className="font-display text-3xl text-fp-ink">Match days</h2>
      <p className="text-[15px] text-fp-ink-2">
        Before kick-off, tick who is here. After the game, score the other team&apos;s character and pick their Player of the
        Day.
      </p>
      {byDay.map(([day, games]) => (
        <div key={day} className="space-y-2">
          <p className="text-[13px] font-bold uppercase tracking-wide text-fp-ink-2">{niceDate(day)}</p>
          {games.map((g) => (
            <GameCard key={g.id} game={g} token={token} onSaved={load} />
          ))}
        </div>
      ))}
    </section>
  )
}

interface RefGames {
  league_name: string
  day: string
  days: string[]
  games: Game[]
}

/** The referees' shared link: one day's games, results and character scores (048). */
export function RefereeDay({ token }: { token: string }) {
  const db = useMemo(() => untyped(createClient()), [])
  const [day, setDay] = useState<string | null>(null)
  const [data, setData] = useState<RefGames | null | 'none'>(null)

  const load = useCallback(() => {
    db.rpc('league_ref_games', { p_token: token, p_date: day }).then(({ data }) => setData((data as RefGames | null) || 'none'))
  }, [db, token, day])
  useEffect(load, [load])

  if (data === null)
    return (
      <div className="flex justify-center py-20 text-fp-ink-3">
        <Loader2 className="h-8 w-8 animate-spin" />
      </div>
    )
  if (data === 'none')
    return (
      <div className="rounded-card bg-card p-5">
        <h1 className="font-display text-3xl text-fp-ink">Link not recognised</h1>
        <p className="mt-2 text-[15px] text-fp-ink-2">Check you copied the whole link, or ask the league coordinator for it again.</p>
      </div>
    )

  const days = Array.from(new Set([...data.days, data.day])).sort()
  return (
    <div className="space-y-4">
      <div>
        <p className="text-[13px] font-semibold text-fp-ink-2">{data.league_name} · Referees</p>
        <h1 className="font-display text-4xl text-fp-ink">{niceDate(data.day)}</h1>
        <p className="mt-1 text-[15px] text-fp-ink-2">Enter each score after the final whistle, then score both teams&apos; character.</p>
      </div>
      {days.length > 1 && (
        <div className="flex gap-2 overflow-x-auto">
          {days.map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => setDay(d)}
              className={`shrink-0 rounded-full px-4 py-2 text-sm font-semibold ${d === data.day ? 'bg-fp-ink text-white' : 'bg-card text-fp-ink-2'}`}
            >
              {niceDate(d)}
            </button>
          ))}
        </div>
      )}
      {data.games.length === 0 ? (
        <div className="rounded-card bg-card p-5 text-[15px] text-fp-ink-2">No games on this day.</div>
      ) : (
        data.games.map((g) => <GameCard key={g.id} game={g} token={token} onSaved={load} />)
      )}
    </div>
  )
}

export function groupByDay(games: Game[]): [string, Game[]][] {
  const m = new Map<string, Game[]>()
  for (const g of games) {
    if (!m.has(g.match_date)) m.set(g.match_date, [])
    m.get(g.match_date)!.push(g)
  }
  return Array.from(m.entries())
}
