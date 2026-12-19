'use client'

import { useState } from 'react'
import { Search } from 'lucide-react'
import type { TodayTeam } from '@/lib/checkin/today'
import { TeamRow } from './TeamRow'

function Group({ title, teams, compact, sub }: { title: string; teams: TodayTeam[]; compact?: boolean; sub?: (t: TodayTeam) => string }) {
  if (teams.length === 0) return null
  return (
    <section className="space-y-2">
      <h2 className="text-xs font-bold uppercase tracking-wide text-fp-ink-3">{title}</h2>
      <ul className="rounded-[18px] bg-card">
        {teams.map((t) => (
          <TeamRow key={t.id} team={t} compact={compact} subtitle={sub?.(t)} />
        ))}
      </ul>
    </section>
  )
}

/** Every team (mockup A2): my teams first, then teams checking in now, then the rest. */
export function AllTeams({ teams, lastIn }: { teams: TodayTeam[]; lastIn: Record<string, string> }) {
  const [q, setQ] = useState('')
  const needle = q.trim().toLowerCase()
  const shown = needle ? teams.filter((t) => t.name.toLowerCase().includes(needle)) : teams

  const mine = shown.filter((t) => t.mine)
  const active = shown.filter((t) => !t.mine && t.inCount > 0)
  const quiet = shown.filter((t) => !t.mine && t.inCount === 0)

  return (
    <div className="space-y-4">
      <label className="flex h-12 items-center gap-2 rounded-xl bg-card px-4">
        <Search className="h-[18px] w-[18px] text-fp-ink-3" />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Find a team"
          aria-label="Find a team"
          className="h-full flex-1 bg-transparent text-base text-fp-ink outline-none placeholder:text-fp-ink-3"
        />
      </label>
      <Group title="My teams" teams={mine} sub={(t) => (t.inCount > 0 ? `Last in ${lastIn[t.id]}` : 'No one in yet')} />
      <Group title="Other teams · checking in now" teams={active} sub={(t) => `Last in ${lastIn[t.id]}`} />
      <Group title={`No one in yet · ${quiet.length}`} teams={quiet} compact />
      {shown.length === 0 && <p className="text-center text-[15px] text-fp-ink-2">No team matches “{q}”.</p>}
    </div>
  )
}
