'use client'

import { useEffect, useMemo, useState } from 'react'
import { Check, Copy, Loader2 } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { untyped } from '@/lib/checkin/db'
import { LeagueShell } from '@/components/league/LeagueShell'
import { SquadEditor, emptyRow, squadPayload, type SquadRow } from '@/components/league/SquadEditor'

interface Info {
  league_name: string
  age_groups: string[]
  teams_per_group: number
  closes_on: string | null
  is_open: boolean
  group_counts: Record<string, number>
}

const input =
  'h-12 w-full rounded-xl border border-[#DADADA] bg-white px-3 text-base text-fp-ink outline-none focus:border-fp-ink'

function niceDate(d: string) {
  return new Intl.DateTimeFormat('en-SG', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(`${d}T00:00:00Z`)
  )
}

/** Public team sign-up for outside clubs (033). No login: the link carries the league's code. */
export default function LeagueRegisterPage() {
  const db = useMemo(() => untyped(createClient()), [])
  const [code, setCode] = useState('')
  const [info, setInfo] = useState<Info | null | 'missing'>(null)
  const [ageGroup, setAgeGroup] = useState('')
  const [club, setClub] = useState('')
  const [teamName, setTeamName] = useState('')
  const [manager, setManager] = useState('')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [consent, setConsent] = useState(false)
  const [rows, setRows] = useState<SquadRow[]>([emptyRow(), emptyRow(), emptyRow()])
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [token, setToken] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    const c = (new URLSearchParams(window.location.search).get('code') || '').toUpperCase().replace(/[^A-Z0-9]/g, '')
    setCode(c)
    if (!c) return setInfo('missing')
    db.rpc('league_signup_info', { p_code: c }).then(({ data }) => {
      const row = (Array.isArray(data) ? data[0] : data) as Info | undefined
      setInfo(row || 'missing')
    })
  }, [db])

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    if (!ageGroup) return setError('Pick an age group.')
    if (!consent) return setError('Please confirm the club has parent consent for every child listed.')
    const { players, problem } = squadPayload(rows)
    if (problem) return setError(problem)
    setBusy(true)
    const { data, error: err } = await db.rpc('league_register_team', {
      p_code: code,
      p_age_group: ageGroup,
      p_club: club,
      p_team_name: teamName || `${club} ${ageGroup}`,
      p_manager_name: manager,
      p_manager_phone: phone,
      p_manager_email: email,
      p_consent: consent,
      p_players: players,
    })
    setBusy(false)
    if (err) return setError(err.message.replace(/^.*?:\s*/, '') || "Couldn't save. Try again.")
    setToken(data as string)
    window.scrollTo(0, 0)
  }

  if (info === null)
    return (
      <LeagueShell>
        <div className="flex justify-center py-20 text-fp-ink-3">
          <Loader2 className="h-8 w-8 animate-spin" />
        </div>
      </LeagueShell>
    )

  if (info === 'missing')
    return (
      <LeagueShell>
        <div className="rounded-card bg-card p-5">
          <h1 className="font-display text-3xl text-fp-ink">Link not recognised</h1>
          <p className="mt-2 text-[15px] text-fp-ink-2">Ask the league coordinator for the team sign-up link.</p>
        </div>
      </LeagueShell>
    )

  if (token) {
    const link = `${window.location.origin}/cfl/team/${token}`
    return (
      <LeagueShell>
        <div className="space-y-4 rounded-card bg-card p-5">
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-status-present text-white">
            <Check className="h-6 w-6" />
          </span>
          <h1 className="font-display text-4xl text-fp-ink">Team registered</h1>
          <p className="text-[15px] text-fp-ink-2">
            The coordinator will confirm your place. Save this private link: it lets you change your squad
            {info.closes_on ? ` until ${niceDate(info.closes_on)}` : ''}. Don&apos;t share it outside your club.
          </p>
          <p className="break-all rounded-xl bg-[#F4F4F2] px-3 py-3 text-sm font-semibold text-fp-ink">{link}</p>
          <button
            type="button"
            onClick={async () => {
              await navigator.clipboard.writeText(link)
              setCopied(true)
            }}
            className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-fp-ink text-[15px] font-semibold text-white"
          >
            {copied ? <Check className="h-5 w-5" /> : <Copy className="h-5 w-5" />} {copied ? 'Copied' : 'Copy my link'}
          </button>
        </div>
      </LeagueShell>
    )
  }

  if (!info.is_open)
    return (
      <LeagueShell>
        <div className="rounded-card bg-card p-5">
          <h1 className="font-display text-3xl text-fp-ink">Registration has closed</h1>
          <p className="mt-2 text-[15px] text-fp-ink-2">Contact the league coordinator if you still need a place.</p>
        </div>
      </LeagueShell>
    )

  return (
    <LeagueShell>
      <form onSubmit={submit} className="space-y-5">
        <div>
          <h1 className="font-display text-4xl text-fp-ink">Register a team</h1>
          <p className="mt-1 text-[15px] text-fp-ink-2">
            {info.league_name}
            {info.closes_on ? ` · closes ${niceDate(info.closes_on)}` : ''}
          </p>
        </div>

        <section className="space-y-3 rounded-card bg-card p-5">
          <h2 className="text-[17px] font-bold text-fp-ink">Age group</h2>
          <div className="grid grid-cols-3 gap-2">
            {info.age_groups.map((g) => {
              const n = info.group_counts[g] || 0
              const full = n >= info.teams_per_group
              return (
                <button
                  key={g}
                  type="button"
                  onClick={() => setAgeGroup(g)}
                  className={`rounded-xl border-2 px-2 py-3 text-center ${ageGroup === g ? 'border-[#111] bg-[#111] text-white' : 'border-[#DADADA] bg-white text-fp-ink'}`}
                >
                  <span className="block font-display text-2xl">{g}</span>
                  <span className={`block text-xs ${ageGroup === g ? 'text-white/80' : 'text-fp-ink-3'}`}>
                    {full ? 'Waiting list' : `${n} of ${info.teams_per_group} places`}
                  </span>
                </button>
              )
            })}
          </div>
        </section>

        <section className="space-y-3 rounded-card bg-card p-5">
          <h2 className="text-[17px] font-bold text-fp-ink">Club and team manager</h2>
          <label className="block space-y-1">
            <span className="text-[13px] font-semibold text-fp-ink-2">Club</span>
            <input required value={club} onChange={(e) => setClub(e.target.value)} maxLength={120} className={input} />
          </label>
          <label className="block space-y-1">
            <span className="text-[13px] font-semibold text-fp-ink-2">Team name (optional)</span>
            <input
              value={teamName}
              onChange={(e) => setTeamName(e.target.value)}
              placeholder={club && ageGroup ? `${club} ${ageGroup}` : ''}
              maxLength={120}
              className={input}
            />
          </label>
          <label className="block space-y-1">
            <span className="text-[13px] font-semibold text-fp-ink-2">Team manager&apos;s name</span>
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
          <div>
            <h2 className="text-[17px] font-bold text-fp-ink">Squad</h2>
            <p className="text-[13px] text-fp-ink-2">First name, last initial and year born only. You can change this later.</p>
          </div>
          <SquadEditor rows={rows} onChange={setRows} />
        </section>

        <label className="flex cursor-pointer items-start gap-3 rounded-card bg-card p-5">
          <input
            type="checkbox"
            checked={consent}
            onChange={(e) => setConsent(e.target.checked)}
            className="mt-0.5 h-5 w-5 shrink-0 accent-[#E4312B]"
          />
          <span className="text-[15px] text-fp-ink">
            I confirm our club has consent from a parent of every child listed for them to play in the league.
          </span>
        </label>

        {error && (
          <p className="rounded-xl bg-status-absent-bg px-4 py-3 text-[15px] font-semibold text-status-absent">{error}</p>
        )}
        <button
          type="submit"
          disabled={busy}
          className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary text-[15px] font-bold text-white hover:bg-fp-red-dark disabled:opacity-60"
        >
          {busy && <Loader2 className="h-5 w-5 animate-spin" />} Register team
        </button>
      </form>
    </LeagueShell>
  )
}
