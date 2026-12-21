'use client'

import { useEffect, useMemo, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { untyped } from '@/lib/checkin/db'
import { LeagueShell } from '@/components/league/LeagueShell'
import { SquadEditor, emptyRow, squadPayload, type SquadRow } from '@/components/league/SquadEditor'
import { TeamMatchDays } from '@/components/league/LinkGames'

interface MyTeam {
  league_name: string
  closes_on: string | null
  is_open: boolean
  age_group: string
  club: string
  team_name: string
  manager_name: string
  manager_phone: string
  manager_email: string | null
  status: 'pending' | 'approved' | 'withdrawn'
  players: { first_name: string; last_initial: string; birth_year: number }[]
}

const input =
  'h-12 w-full rounded-xl border border-[#DADADA] bg-white px-3 text-base text-fp-ink outline-none focus:border-fp-ink'

const STATUS = {
  pending: 'Waiting for the coordinator to confirm',
  approved: 'Place confirmed',
  withdrawn: 'Withdrawn',
}

/** A team manager's private page (033): change contacts and squad until registration closes.
 *  From 048 it also shows the team's match days: team sheet, character score, Player of the Day. */
export default function LeagueMyTeamPage({ params }: { params: { token: string } }) {
  const db = useMemo(() => untyped(createClient()), [])
  const [team, setTeam] = useState<MyTeam | null | 'missing'>(null)
  const [teamName, setTeamName] = useState('')
  const [manager, setManager] = useState('')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [rows, setRows] = useState<SquadRow[]>([emptyRow()])
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!/^[0-9a-f-]{36}$/i.test(params.token)) return setTeam('missing')
    db.rpc('league_my_team', { p_token: params.token }).then(({ data }) => {
      const t = data as MyTeam | null
      if (!t) return setTeam('missing')
      setTeam(t)
      setTeamName(t.team_name)
      setManager(t.manager_name)
      setPhone(t.manager_phone)
      setEmail(t.manager_email || '')
      setRows(
        t.players.length
          ? t.players.map((p) => ({ first_name: p.first_name, last_initial: p.last_initial, birth_year: String(p.birth_year) }))
          : [emptyRow()]
      )
    })
  }, [db, params.token])

  async function save(e: React.FormEvent) {
    e.preventDefault()
    setMsg(null)
    const { players, problem } = squadPayload(rows)
    if (problem) return setMsg({ ok: false, text: problem })
    setBusy(true)
    const { data, error } = await db.rpc('league_update_my_team', {
      p_token: params.token,
      p_team_name: teamName,
      p_manager_name: manager,
      p_manager_phone: phone,
      p_manager_email: email,
      p_players: players,
    })
    setBusy(false)
    if (error) return setMsg({ ok: false, text: error.message.replace(/^.*?:\s*/, '') || "Couldn't save. Try again." })
    setMsg({ ok: true, text: `Saved · ${data} players` })
  }

  if (team === null)
    return (
      <LeagueShell>
        <div className="flex justify-center py-20 text-fp-ink-3">
          <Loader2 className="h-8 w-8 animate-spin" />
        </div>
      </LeagueShell>
    )
  if (team === 'missing')
    return (
      <LeagueShell>
        <div className="rounded-card bg-card p-5">
          <h1 className="font-display text-3xl text-fp-ink">Link not recognised</h1>
          <p className="mt-2 text-[15px] text-fp-ink-2">Check you copied the whole link, or contact the league coordinator.</p>
        </div>
      </LeagueShell>
    )

  const canEdit = team.is_open && team.status !== 'withdrawn'

  return (
    <LeagueShell>
      <div className="mb-8">
        <TeamMatchDays token={params.token} />
      </div>
      <form onSubmit={save} className="space-y-5">
        <div>
          <p className="text-[13px] font-semibold text-fp-ink-2">
            {team.league_name} · {team.age_group}
          </p>
          <h1 className="font-display text-4xl text-fp-ink">{team.team_name}</h1>
          <p className={`mt-1 text-[15px] font-semibold ${team.status === 'approved' ? 'text-status-present' : 'text-fp-ink-2'}`}>
            {STATUS[team.status]}
          </p>
          {!canEdit && (
            <p className="mt-2 text-[15px] text-fp-ink-2">Changes are closed. Contact the league coordinator to change your squad.</p>
          )}
        </div>

        <fieldset disabled={!canEdit} className="space-y-5">
          <section className="space-y-3 rounded-card bg-card p-5">
            <h2 className="text-[17px] font-bold text-fp-ink">Team manager</h2>
            <label className="block space-y-1">
              <span className="text-[13px] font-semibold text-fp-ink-2">Team name</span>
              <input required value={teamName} onChange={(e) => setTeamName(e.target.value)} maxLength={120} className={input} />
            </label>
            <label className="block space-y-1">
              <span className="text-[13px] font-semibold text-fp-ink-2">Name</span>
              <input required value={manager} onChange={(e) => setManager(e.target.value)} maxLength={120} className={input} />
            </label>
            <label className="block space-y-1">
              <span className="text-[13px] font-semibold text-fp-ink-2">Mobile number</span>
              <input required type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={40} className={input} />
            </label>
            <label className="block space-y-1">
              <span className="text-[13px] font-semibold text-fp-ink-2">Email (optional)</span>
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={200} className={input} />
            </label>
          </section>

          <section className="space-y-3 rounded-card bg-card p-5">
            <h2 className="text-[17px] font-bold text-fp-ink">Squad</h2>
            <SquadEditor rows={rows} onChange={setRows} />
          </section>
        </fieldset>

        {msg && (
          <p
            className={`rounded-xl px-4 py-3 text-[15px] font-semibold ${msg.ok ? 'bg-status-present/10 text-status-present' : 'bg-status-absent-bg text-status-absent'}`}
          >
            {msg.text}
          </p>
        )}
        {canEdit && (
          <button
            type="submit"
            disabled={busy}
            className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary text-[15px] font-bold text-white hover:bg-fp-red-dark disabled:opacity-60"
          >
            {busy && <Loader2 className="h-5 w-5 animate-spin" />} Save changes
          </button>
        )}
      </form>
    </LeagueShell>
  )
}
