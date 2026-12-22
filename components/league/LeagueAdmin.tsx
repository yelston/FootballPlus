'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { CalendarDays, Check, ChevronDown, ChevronRight, Copy, Loader2, Phone, Trophy, Undo2, X } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { untyped } from '@/lib/checkin/db'
import { useToast } from '@/components/ui/toast'

export interface LeagueRow {
  id: string
  name: string
  age_groups: string[]
  teams_per_group: number
  registration_code: string
  registration_closes_on: string | null
}

export interface LeagueTeamRow {
  id: string
  age_group: string
  club: string
  team_name: string
  manager_name: string
  manager_phone: string
  manager_email: string | null
  status: 'pending' | 'approved' | 'withdrawn'
  created_at: string
  league_players: { first_name: string; last_initial: string; birth_year: number }[]
}

const chip = {
  pending: 'bg-[#FFF4D6] text-[#8A5A00]',
  approved: 'bg-status-present/10 text-status-present',
  withdrawn: 'bg-[#EDEDED] text-fp-ink-3',
}
const label = { pending: 'To confirm', approved: 'Confirmed', withdrawn: 'Withdrawn' }

function niceDate(d: string) {
  return new Intl.DateTimeFormat('en-SG', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(`${d}T00:00:00Z`)
  )
}

/** Coordinator view: the sign-up link, then teams per age group with confirm / withdraw. */
export function LeagueAdmin({ league, teams, signupUrl }: { league: LeagueRow; teams: LeagueTeamRow[]; signupUrl: string }) {
  const db = useMemo(() => untyped(createClient()), [])
  const router = useRouter()
  const toast = useToast()
  const [open, setOpen] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [closes, setCloses] = useState(league.registration_closes_on || '')

  async function setStatus(t: LeagueTeamRow, status: LeagueTeamRow['status']) {
    setBusy(t.id)
    const { error } = await db.from('league_teams').update({ status, updated_at: new Date().toISOString() }).eq('id', t.id)
    setBusy(null)
    if (error) return toast.error("Couldn't save. Try again.")
    toast.success(status === 'approved' ? `${t.team_name} confirmed` : status === 'withdrawn' ? `${t.team_name} withdrawn` : `${t.team_name} back to "to confirm"`)
    router.refresh()
  }

  async function saveCloses() {
    const { error } = await db.from('leagues').update({ registration_closes_on: closes || null }).eq('id', league.id)
    if (error) return toast.error("Couldn't save the date.")
    toast.success('Closing date saved')
    router.refresh()
  }

  const total = teams.filter((t) => t.status !== 'withdrawn').length

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <div>
        <p className="text-[13px] font-semibold text-fp-ink-2">League</p>
        <h1 className="font-display text-4xl text-fp-ink md:text-5xl">{league.name}</h1>
        <p className="mt-1 text-[15px] text-fp-ink-2">
          {total} of {league.teams_per_group * league.age_groups.length} teams registered
        </p>
      </div>

      <Link href="/league/day" className="flex min-h-[64px] items-center gap-3 rounded-card bg-fp-ink px-5 py-3 text-white">
        <CalendarDays className="h-5 w-5 shrink-0" />
        <span className="flex-1">
          <span className="block text-base font-bold">Classification round</span>
          <span className="block text-[13px] text-white/70">Pools, fixtures, scores and final positions</span>
        </span>
        <ChevronRight className="h-5 w-5 shrink-0" />
      </Link>

      <Link href="/league/parts" className="flex min-h-[64px] items-center gap-3 rounded-card bg-primary px-5 py-3 text-white">
        <Trophy className="h-5 w-5 shrink-0" />
        <span className="flex-1">
          <span className="block text-base font-bold">Part I and Part II</span>
          <span className="block text-[13px] text-white/80">Fixtures, referees, match day, league page and report</span>
        </span>
        <ChevronRight className="h-5 w-5 shrink-0" />
      </Link>

      <section className="space-y-3 rounded-card bg-card p-5">
        <h2 className="text-[17px] font-bold text-fp-ink">Team sign-up link</h2>
        <p className="text-sm text-fp-ink-2">
          Send this to each club&apos;s team manager. They don&apos;t need an account. Each team gets its own private link to
          change their squad until the closing date.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <span className="min-w-0 flex-1 break-all rounded-xl bg-[#F4F4F2] px-3 py-3 text-sm font-semibold text-fp-ink">{signupUrl}</span>
          <button
            type="button"
            onClick={async () => {
              await navigator.clipboard.writeText(signupUrl)
              toast.success('Link copied')
            }}
            className="flex h-11 items-center gap-1.5 rounded-xl bg-fp-ink px-4 text-sm font-semibold text-white"
          >
            <Copy className="h-4 w-4" /> Copy
          </button>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <label className="space-y-1">
            <span className="block text-[13px] font-semibold text-fp-ink-2">Registration closes (last day)</span>
            <input
              type="date"
              value={closes}
              onChange={(e) => setCloses(e.target.value)}
              className="h-11 rounded-xl border border-[#DADADA] bg-white px-3 text-base text-fp-ink"
            />
          </label>
          {closes !== (league.registration_closes_on || '') && (
            <button type="button" onClick={saveCloses} className="h-11 rounded-xl bg-primary px-4 text-sm font-bold text-white">
              Save date
            </button>
          )}
          {league.registration_closes_on && closes === league.registration_closes_on && (
            <span className="pb-3 text-sm text-fp-ink-3">Closes {niceDate(league.registration_closes_on)}</span>
          )}
        </div>
      </section>

      {league.age_groups.map((g) => {
        const list = teams.filter((t) => t.age_group === g)
        const live = list.filter((t) => t.status !== 'withdrawn').length
        return (
          <section key={g} className="space-y-2">
            <h2 className="flex items-baseline gap-2 px-1">
              <span className="font-display text-3xl text-fp-ink">{g}</span>
              <span className={`text-sm font-semibold ${live > league.teams_per_group ? 'text-status-absent' : 'text-fp-ink-2'}`}>
                {live} of {league.teams_per_group}
                {live > league.teams_per_group && ' · over the limit'}
              </span>
            </h2>
            {list.length === 0 ? (
              <p className="rounded-card bg-card px-5 py-4 text-sm text-fp-ink-2">No teams yet.</p>
            ) : (
              <ul className="rounded-card bg-card">
                {list.map((t) => {
                  const expanded = open === t.id
                  return (
                    <li key={t.id} className="border-b border-[#EDEDED] last:border-b-0">
                      <button
                        type="button"
                        onClick={() => setOpen(expanded ? null : t.id)}
                        className="flex min-h-[64px] w-full items-center gap-3 px-5 py-2 text-left"
                      >
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-base font-bold text-fp-ink">{t.team_name}</span>
                          <span className="block truncate text-[13px] text-fp-ink-2">
                            {t.club} · {t.league_players.length} players · {t.manager_name}
                          </span>
                        </span>
                        <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-bold ${chip[t.status]}`}>{label[t.status]}</span>
                        <ChevronDown className={`h-4 w-4 shrink-0 text-fp-ink-3 transition-transform ${expanded ? 'rotate-180' : ''}`} />
                      </button>
                      {expanded && (
                        <div className="space-y-3 px-5 pb-4">
                          <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-fp-ink-2">
                            <a href={`tel:${t.manager_phone}`} className="inline-flex items-center gap-1 font-semibold text-fp-ink">
                              <Phone className="h-4 w-4" /> {t.manager_phone}
                            </a>
                            {t.manager_email && <a href={`mailto:${t.manager_email}`}>{t.manager_email}</a>}
                            <span>Consent confirmed by the club</span>
                          </div>
                          {t.league_players.length > 0 ? (
                            <ol className="grid grid-cols-1 gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
                              {[...t.league_players]
                                .sort((a, b) => a.first_name.localeCompare(b.first_name))
                                .map((p, i) => (
                                  <li key={i} className="flex justify-between border-b border-[#F1F1F1] py-1">
                                    <span className="text-fp-ink">
                                      {p.first_name} {p.last_initial}.
                                    </span>
                                    <span className="text-fp-ink-3">{p.birth_year}</span>
                                  </li>
                                ))}
                            </ol>
                          ) : (
                            <p className="text-sm text-fp-ink-2">No players listed yet.</p>
                          )}
                          <div className="flex flex-wrap gap-2">
                            {t.status !== 'approved' && t.status !== 'withdrawn' && (
                              <button
                                type="button"
                                disabled={busy === t.id}
                                onClick={() => setStatus(t, 'approved')}
                                className="flex h-11 items-center gap-1.5 rounded-xl bg-primary px-4 text-sm font-bold text-white disabled:opacity-60"
                              >
                                {busy === t.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />} Confirm place
                              </button>
                            )}
                            {t.status !== 'withdrawn' ? (
                              <button
                                type="button"
                                disabled={busy === t.id}
                                onClick={() => setStatus(t, 'withdrawn')}
                                className="flex h-11 items-center gap-1.5 rounded-xl border border-[#DADADA] px-4 text-sm font-semibold text-fp-ink disabled:opacity-60"
                              >
                                <X className="h-4 w-4" /> Withdraw
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={busy === t.id}
                                onClick={() => setStatus(t, 'pending')}
                                className="flex h-11 items-center gap-1.5 rounded-xl border border-[#DADADA] px-4 text-sm font-semibold text-fp-ink disabled:opacity-60"
                              >
                                <Undo2 className="h-4 w-4" /> Bring back
                              </button>
                            )}
                          </div>
                        </div>
                      )}
                    </li>
                  )
                })}
              </ul>
            )}
          </section>
        )
      })}
    </div>
  )
}
