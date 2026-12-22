'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { untyped } from '@/lib/checkin/db'
import { GameCard } from '@/components/league/GameCard'
import { niceDate, todaySG, type Game } from '@/lib/league'

/** Coordinator's match-day screen (048): every game of a day, with team sheets, results, character and Player of the Day. */
export function AdminMatchDay({ leagueId, leagueName, days }: { leagueId: string; leagueName: string; days: string[] }) {
  const db = useMemo(() => untyped(createClient()), [])
  const today = todaySG()
  const [day, setDay] = useState(() => days.find((d) => d >= today) || days[days.length - 1] || today)
  const [games, setGames] = useState<Game[] | null>(null)
  const [group, setGroup] = useState('all')

  const load = useCallback(() => {
    db.rpc('league_admin_games', { p_league_id: leagueId, p_date: day }).then(({ data }) => setGames((data as Game[]) || []))
  }, [db, leagueId, day])
  useEffect(load, [load])

  const groups = Array.from(new Set((games || []).map((g) => g.age_group))).sort()
  const shown = (games || []).filter((g) => group === 'all' || g.age_group === group)
  const played = (games || []).filter((g) => g.status === 'played').length

  return (
    <div className="space-y-4">
      <div>
        <p className="text-[13px] font-semibold text-fp-ink-2">{leagueName}</p>
        <h1 className="font-display text-4xl text-fp-ink md:text-5xl">Match day</h1>
        <p className="mt-1 text-[15px] text-fp-ink-2">
          {niceDate(day)}
          {games && games.length > 0 && ` · ${played} of ${games.length} played`}
        </p>
      </div>

      <div className="flex gap-2 overflow-x-auto pb-1">
        {days.map((d) => (
          <button
            key={d}
            type="button"
            onClick={() => (setDay(d), setGames(null))}
            className={`shrink-0 rounded-full px-4 py-2 text-sm font-semibold ${d === day ? 'bg-fp-ink text-white' : 'bg-card text-fp-ink-2'}`}
          >
            {niceDate(d)}
          </button>
        ))}
      </div>

      {groups.length > 1 && (
        <div className="flex gap-2">
          {['all', ...groups].map((g) => (
            <button
              key={g}
              type="button"
              onClick={() => setGroup(g)}
              className={`rounded-full px-3 py-1.5 text-[13px] font-bold ${g === group ? 'bg-primary text-white' : 'bg-card text-fp-ink-2'}`}
            >
              {g === 'all' ? 'All' : g}
            </button>
          ))}
        </div>
      )}

      {games === null ? (
        <div className="flex justify-center py-16 text-fp-ink-3">
          <Loader2 className="h-8 w-8 animate-spin" />
        </div>
      ) : shown.length === 0 ? (
        <div className="rounded-card bg-card p-5 text-[15px] text-fp-ink-2">No games on this day.</div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {shown.map((g) => (
            <GameCard key={g.id} game={g} token={null} onSaved={load} />
          ))}
        </div>
      )}
    </div>
  )
}
