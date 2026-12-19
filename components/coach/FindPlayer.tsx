'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, Loader2, Search } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { untyped } from '@/lib/checkin/db'
import { formatTime, todayInSingapore } from '@/lib/checkin/time'
import { useToast } from '@/components/ui/toast'

type Found = {
  id: string
  firstName: string
  lastName: string
  preferredName: string | null
  teams: { id: string; name: string }[]
}

type RawPlayer = Omit<Found, 'teams'> & {
  player_teams: { teamId: string; teams: { id: string; name: string } | null }[] | null
}

function displayName(p: Found) {
  return `${p.preferredName || p.firstName} ${p.lastName}`.trim()
}

/**
 * "Check player by name" (mockup C), for the rare player who can't scan. Searches
 * every team; a player on two teams gets a button for each.
 */
export function FindPlayer() {
  const db = useMemo(() => untyped(createClient()), [])
  const toast = useToast()
  const [q, setQ] = useState('')
  const [results, setResults] = useState<Found[]>([])
  const [ins, setIns] = useState<Record<string, string | null>>({}) // `${player}:${team}` -> time
  const [searching, setSearching] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const seq = useRef(0)

  useEffect(() => {
    const term = q.trim().replace(/[%*,()]/g, "")
    if (term.length < 2) {
      setResults([])
      return
    }
    const mine = ++seq.current
    setSearching(true)
    const t = setTimeout(async () => {
      const like = `*${term}*`
      const { data } = await db
        .from('players')
        .select('id, firstName, lastName, preferredName, player_teams(teamId, teams(id, name))')
        .or(`firstName.ilike.${like},lastName.ilike.${like},preferredName.ilike.${like}`)
        .order('firstName')
        .limit(20)
      const found = ((data || []) as unknown as RawPlayer[]).map(({ player_teams, ...p }) => ({
        ...p,
        teams: (player_teams || []).flatMap((pt) => (pt.teams ? [pt.teams] : [])),
      }))
      const ids = found.map((p) => p.id)
      const map: Record<string, string | null> = {}
      if (ids.length) {
        const { data: att } = await db
          .from('session_attendance')
          .select('player_id, checked_in_at, sessions!inner(team_id, session_date, source)')
          .in('player_id', ids)
          .eq('sessions.session_date', todayInSingapore())
          .eq('sessions.source', 'app')
          .in('status', ['present', 'late'])
        for (const a of (att || []) as unknown as { player_id: string; checked_in_at: string | null; sessions: { team_id: string } }[]) {
          map[`${a.player_id}:${a.sessions.team_id}`] = a.checked_in_at
        }
      }
      if (mine !== seq.current) return
      setResults(found)
      setIns(map)
      setSearching(false)
    }, 250)
    return () => clearTimeout(t)
  }, [q, db])

  async function checkIn(p: Found, teamId: string) {
    const key = `${p.id}:${teamId}`
    setBusy(key)
    const { data, error } = await db.rpc('staff_check_in', { p_team_id: teamId, p_player_id: p.id })
    setBusy(null)
    if (error) {
      toast.error(
        error.code === '42501'
          ? "You can only check in players on your own teams."
          : `Couldn't check in ${p.preferredName || p.firstName}. Try again.`
      )
      return
    }
    const row = Array.isArray(data) ? data[0] : data
    setIns((m) => ({ ...m, [key]: row?.checked_in_at ?? new Date().toISOString() }))
    toast.success(`${displayName(p)} checked in`)
  }

  return (
    <div className="space-y-4">
      <label className="flex h-12 items-center gap-2 rounded-xl bg-card px-4">
        <Search className="h-[18px] w-[18px] text-fp-ink-3" />
        <input
          autoFocus
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Type a player's name"
          aria-label="Player name"
          className="h-full flex-1 bg-transparent text-base text-fp-ink outline-none placeholder:text-fp-ink-3"
        />
        {searching && <Loader2 className="h-4 w-4 animate-spin text-fp-ink-3" />}
      </label>

      {q.trim().length >= 2 && !searching && results.length === 0 && (
        <p className="text-center text-[15px] text-fp-ink-2">No player matches “{q.trim()}”.</p>
      )}

      {results.length > 0 && (
        <ul className="rounded-[18px] bg-card">
          {results.map((p) => (
            <li key={p.id} className="space-y-2 border-b border-[#EDEDED] px-4 py-3 last:border-b-0">
              <p className="text-base font-semibold text-fp-ink">{displayName(p)}</p>
              {p.teams.length === 0 ? (
                <p className="text-[13px] text-fp-ink-2">Not on a team yet</p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {p.teams.map((t) => {
                    const key = `${p.id}:${t.id}`
                    const inAt = key in ins ? ins[key] : undefined
                    if (inAt !== undefined) {
                      return (
                        <span
                          key={t.id}
                          className="flex h-10 items-center gap-1.5 rounded-xl bg-status-present/10 px-3 text-sm font-semibold text-status-present"
                        >
                          <Check className="h-4 w-4" /> In · {t.name} · {formatTime(inAt)}
                        </span>
                      )
                    }
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => checkIn(p, t.id)}
                        disabled={busy === key}
                        className="flex h-10 items-center gap-1.5 rounded-xl bg-primary px-3 text-sm font-bold text-white hover:bg-fp-red-dark disabled:opacity-60"
                      >
                        {busy === key ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                        Check in{p.teams.length > 1 ? ` · ${t.name}` : ''}
                      </button>
                    )
                  })}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      <p className="text-center text-[13px] text-fp-ink-3">
        For players who can&apos;t scan. It counts the same as a scan. To undo, open the player&apos;s team.
      </p>
    </div>
  )
}
