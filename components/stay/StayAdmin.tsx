'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Check, Loader2 } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { untyped } from '@/lib/checkin/db'
import { useToast } from '@/components/ui/toast'
import { Switch } from '@/components/ui/switch'
import { shortDate } from '@/lib/points'
import type { StayPlayer, StaySettings, StaySummary } from '@/lib/stay'

const field = 'h-11 w-full rounded-xl border border-[#DADADA] bg-white px-3 text-base text-fp-ink'
const area = 'w-full rounded-xl border border-[#DADADA] bg-white px-3 py-2 text-[15px] text-fp-ink'
const label = 'block text-[13px] font-semibold text-fp-ink-2'

const BAND: Record<string, string> = { low: 'bg-status-absent-bg text-fp-ink', middle: 'bg-[#F4F4F2] text-fp-ink', high: 'bg-[#E3F5EA] text-fp-ink' }

/** The STAY page: players with age group, get-started and WEMWBS (names and scores for the lead only). */
export function StayPlayers({ players, isLead, today }: { players: StayPlayer[]; isLead: boolean; today: string }) {
  const db = useMemo(() => untyped(createClient()), [])
  const router = useRouter()
  const toast = useToast()
  const [busy, setBusy] = useState<string | null>(null)
  const [paper, setPaper] = useState<{ id: string; total: string } | null>(null)

  async function started(p: StayPlayer) {
    setBusy(p.player_id)
    const { error } = await db.rpc('set_get_started', { p_player_id: p.player_id, p_on: today })
    setBusy(null)
    if (error) return toast.error("You can't change this player.")
    router.refresh()
  }

  async function savePaper() {
    if (!paper) return
    const total = Number(paper.total)
    if (!(total >= 14 && total <= 70)) return toast.error('A WEMWBS total is between 14 and 70.')
    setBusy(paper.id)
    const { error } = await db.rpc('enter_wemwbs_paper', { p_player_id: paper.id, p_total: total, p_taken_on: today, p_round_label: null })
    setBusy(null)
    if (error) return toast.error("Couldn't save it.")
    setPaper(null)
    toast.success('Saved.')
    router.refresh()
  }

  if (players.length === 0) {
    return <p className="rounded-card bg-card px-4 py-4 text-sm text-fp-ink-2">No STAY players yet. An admin marks the STAY teams below, then players join with the team code.</p>
  }

  const teams = Array.from(new Set(players.map((p) => p.team_name)))
  return (
    <div className="space-y-4">
      {teams.map((t) => (
        <section key={t}>
          <h2 className="mb-2 px-1 text-xs font-semibold uppercase tracking-wide text-fp-ink-3">{t}</h2>
          <ul className="divide-y divide-fp-line overflow-hidden rounded-card bg-card">
            {players
              .filter((p) => p.team_name === t)
              .map((p) => (
                <li key={`${p.team_id}:${p.player_id}`} className="px-4 py-3">
                  <div className="flex items-center gap-3">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px] font-semibold text-fp-ink">{p.name}</span>
                      <span className="block truncate text-[13px] text-fp-ink-2">
                        {[p.age_group || 'No date of birth', p.get_started ? `Started ${shortDate(p.get_started)}` : 'Not started yet', p.due === 'joining' ? 'WEMWBS to do' : null]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                    </span>
                    {isLead && p.latest_total != null && (
                      <span className={`shrink-0 rounded-full px-2.5 py-1 text-[13px] font-bold ${BAND[p.band || 'middle']}`} title="WEMWBS latest (change from first)">
                        {p.latest_total}
                        {p.change != null && ` (${p.change > 0 ? '+' : ''}${p.change})`}
                      </span>
                    )}
                    {!isLead && p.checks > 0 && <Check className="h-4 w-4 shrink-0 text-[#1E9E5A]" aria-label="WEMWBS done" />}
                    {!p.get_started && (
                      <button type="button" disabled={!!busy} onClick={() => started(p)} className="flex h-10 shrink-0 items-center rounded-xl border border-[#DADADA] bg-white px-3 text-sm font-semibold text-fp-ink disabled:opacity-40">
                        {busy === p.player_id ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Started today'}
                      </button>
                    )}
                    {isLead && paper?.id !== p.player_id && (
                      <button type="button" onClick={() => setPaper({ id: p.player_id, total: '' })} className="h-10 shrink-0 px-1 text-sm font-semibold text-fp-ink-3">
                        Paper
                      </button>
                    )}
                  </div>
                  {paper?.id === p.player_id && (
                    <div className="mt-2 flex gap-2">
                      <input value={paper.total} onChange={(e) => setPaper({ ...paper, total: e.target.value })} inputMode="numeric" placeholder="Paper total (14 to 70)" className={field} />
                      <button type="button" disabled={!!busy} onClick={savePaper} className="h-11 shrink-0 rounded-xl bg-primary px-4 text-sm font-bold text-white disabled:opacity-40">
                        Save
                      </button>
                      <button type="button" onClick={() => setPaper(null)} className="h-11 shrink-0 px-2 text-sm font-semibold text-fp-ink-2">
                        Cancel
                      </button>
                    </div>
                  )}
                </li>
              ))}
          </ul>
        </section>
      ))}
    </div>
  )
}

export function StaySummaryTiles({ s }: { s: StaySummary }) {
  const tiles = [
    { label: 'STAY players', value: String(s.players) },
    { label: 'Did a WEMWBS', value: String(s.with_check) },
    { label: 'Up 3+ points', value: s.with_two ? `${s.up_3_plus} of ${s.with_two}` : '–' },
    { label: 'Low band now', value: String(s.low_now) },
  ]
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {tiles.map((t) => (
        <div key={t.label} className="rounded-card bg-card p-4">
          <p className="font-display text-3xl text-fp-ink">{t.value}</p>
          <p className="text-sm text-fp-ink-2">{t.label}</p>
        </div>
      ))}
    </div>
  )
}

/** Admin: STAY teams, the programme lead, and the WEMWBS text from FP's licence pack. */
export function StaySetup({
  teams,
  staff,
  settings,
}: {
  teams: { id: string; name: string; is_stay: boolean }[]
  staff: { id: string; name: string }[]
  settings: StaySettings
}) {
  const db = useMemo(() => untyped(createClient()), [])
  const router = useRouter()
  const toast = useToast()
  const [lead, setLead] = useState(settings.stay_lead_id || '')
  const [statements, setStatements] = useState((settings.statements || []).join('\n'))
  const [answers, setAnswers] = useState((settings.answers || []).join('\n'))
  const [intro, setIntro] = useState(settings.intro || '')
  const [copyright, setCopyright] = useState(settings.copyright || '')
  const [licensed, setLicensed] = useState(settings.licensed)
  const [low, setLow] = useState(String(settings.low_max))
  const [high, setHigh] = useState(String(settings.high_min))
  const [roundLabel, setRoundLabel] = useState(settings.round_label || '')
  const [roundUntil, setRoundUntil] = useState(settings.round_until || '')
  const [busy, setBusy] = useState(false)
  const locked = settings.answered > 0
  const lines = (s: string) => s.split('\n').map((x) => x.trim()).filter(Boolean)

  async function toggle(id: string, on: boolean) {
    const { error } = await db.rpc('set_stay_team', { p_team_id: id, p_is_stay: on })
    if (error) return toast.error("Couldn't change it.")
    router.refresh()
  }

  async function save() {
    setBusy(true)
    const st = lines(statements)
    const an = lines(answers)
    const { error } = await db.rpc('save_stay_settings', {
      p_lead: lead || null,
      p_statements: st.length ? st : null,
      p_answers: an.length ? an : null,
      p_intro: intro,
      p_copyright: copyright,
      p_licensed: licensed,
      p_low_max: Number(low) || 42,
      p_high_min: Number(high) || 60,
      p_round_label: roundLabel,
      p_round_until: roundUntil || null,
    })
    setBusy(false)
    if (error) {
      const m = error.message
      return toast.error(
        m.includes('14') ? 'Paste all 14 statements, one per line.' : m.includes('5 answers') ? 'Paste all 5 answers, one per line.' : m.includes('copyright') ? 'Add the statements, answers and copyright line before switching it on.' : m.includes('locked') ? "Players have answered, so the wording can't change." : "Couldn't save."
      )
    }
    toast.success('Saved.')
    router.refresh()
  }

  return (
    <section className="space-y-3">
      <h2 className="px-1 text-xs font-semibold uppercase tracking-wide text-fp-ink-3">For admins</h2>
      <div className="rounded-card bg-card p-4">
        <p className="text-[15px] font-bold text-fp-ink">STAY teams</p>
        <p className="text-sm text-fp-ink-2">Players join these with the usual team code. Make a team for each age group (for example STAY U16 and STAY 16+) on the Teams page first.</p>
        <ul className="mt-2 divide-y divide-fp-line">
          {teams.map((t) => (
            <li key={t.id} className="flex min-h-[48px] items-center justify-between gap-3">
              <span className="text-[15px] text-fp-ink">{t.name}</span>
              <Switch checked={t.is_stay} onCheckedChange={(v) => toggle(t.id, v)} aria-label={`${t.name} is a STAY team`} />
            </li>
          ))}
        </ul>
      </div>

      <div className="space-y-3 rounded-card bg-card p-4">
        <p className="text-[15px] font-bold text-fp-ink">Programme lead and WEMWBS</p>
        <label className="block space-y-1">
          <span className={label}>STAY programme lead (sees names and scores, gets the follow-ups)</span>
          <select value={lead} onChange={(e) => setLead(e.target.value)} className={field}>
            <option value="">Nobody yet (follow-ups go to the team&apos;s main coach)</option>
            {staff.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        <p className="text-sm text-fp-ink-2">
          Copy the wording exactly from FP&apos;s WEMWBS licence pack. The app shows it unchanged, in this order, with the copyright line.
          {locked && ' Players have answered, so the statements and answers are locked.'}
        </p>
        <label className="block space-y-1">
          <span className={label}>Introduction (as printed on the form)</span>
          <textarea value={intro} onChange={(e) => setIntro(e.target.value)} rows={2} maxLength={600} className={area} />
        </label>
        <label className="block space-y-1">
          <span className={label}>The 14 statements, one per line ({lines(statements).length} of 14)</span>
          <textarea value={statements} disabled={locked} onChange={(e) => setStatements(e.target.value)} rows={8} className={area} />
        </label>
        <label className="block space-y-1">
          <span className={label}>The 5 answers, lowest first, one per line ({lines(answers).length} of 5)</span>
          <textarea value={answers} disabled={locked} onChange={(e) => setAnswers(e.target.value)} rows={5} className={area} />
        </label>
        <label className="block space-y-1">
          <span className={label}>Copyright line</span>
          <textarea value={copyright} onChange={(e) => setCopyright(e.target.value)} rows={2} maxLength={400} className={area} />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="block space-y-1">
            <span className={label}>Low band: up to</span>
            <input value={low} onChange={(e) => setLow(e.target.value)} inputMode="numeric" className={field} />
          </label>
          <label className="block space-y-1">
            <span className={label}>High band: from</span>
            <input value={high} onChange={(e) => setHigh(e.target.value)} inputMode="numeric" className={field} />
          </label>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <label className="block space-y-1">
            <span className={label}>Finals-day round (name)</span>
            <input value={roundLabel} onChange={(e) => setRoundLabel(e.target.value)} maxLength={60} placeholder="e.g. Window 1 finals" className={field} />
          </label>
          <label className="block space-y-1">
            <span className={label}>Open until</span>
            <input type="date" value={roundUntil} onChange={(e) => setRoundUntil(e.target.value)} className={field} />
          </label>
        </div>
        <label className="flex items-center justify-between gap-3">
          <span className="text-[15px] text-fp-ink">FP has the licence: show the check to STAY players</span>
          <Switch checked={licensed} onCheckedChange={setLicensed} />
        </label>
        <button type="button" disabled={busy} onClick={save} className="flex h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-fp-ink text-sm font-bold text-white disabled:opacity-40">
          {busy && <Loader2 className="h-4 w-4 animate-spin" />} Save
        </button>
      </div>
    </section>
  )
}
