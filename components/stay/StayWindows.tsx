'use client'

import { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Award, CalendarPlus, Download, Loader2, Pencil, Trash2, Vote, X } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { untyped } from '@/lib/checkin/db'
import { useToast } from '@/components/ui/toast'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { VOTE_AWARDS, shortDate, type StayAwardRow, type StayVoteTotal, type StayWindow } from '@/lib/stay'

const field = 'h-11 w-full rounded-xl border border-[#DADADA] bg-white px-3 text-base text-fp-ink'
const dark = 'inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-fp-ink px-4 text-sm font-bold text-white disabled:opacity-50'
const light = 'inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-[#F4F4F2] px-4 text-sm font-semibold text-fp-ink disabled:opacity-50'

function msg(error: { message?: string } | null) {
  const m = (error?.message || '').replace(/^.*?ERROR:\s*/, '').trim()
  return m ? m.charAt(0).toUpperCase() + m.slice(1) : "Couldn't save. Try again."
}

/** STAY windows, window awards, Grand Finale list and captain votes (049). */
export function StayWindows({ windows, isLead }: { windows: StayWindow[]; isLead: boolean }) {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Singapore' }).format(new Date())
  const current = [...windows].filter((w) => w.starts_on <= today).sort((a, b) => b.starts_on.localeCompare(a.starts_on))[0]
  const [selected, setSelected] = useState<string | null>(current?.id || windows[0]?.id || null)
  const [editing, setEditing] = useState<StayWindow | 'new' | null>(windows.length ? null : isLead ? 'new' : null)
  const w = windows.find((x) => x.id === selected) || null

  return (
    <div className="space-y-4">
      <div className="flex gap-2 overflow-x-auto pb-1">
        {windows.map((x) => (
          <button
            key={x.id}
            type="button"
            onClick={() => (setSelected(x.id), setEditing(null))}
            className={`shrink-0 rounded-full px-4 py-2 text-sm font-semibold ${x.id === selected ? 'bg-fp-ink text-white' : 'bg-card text-fp-ink-2'}`}
          >
            {x.label}
          </button>
        ))}
        {isLead && (
          <button type="button" onClick={() => setEditing('new')} className="inline-flex shrink-0 items-center gap-1 rounded-full bg-card px-4 py-2 text-sm font-semibold text-primary">
            <CalendarPlus className="h-4 w-4" /> Add window
          </button>
        )}
      </div>

      {editing && <WindowForm initial={editing === 'new' ? null : editing} onDone={() => setEditing(null)} />}

      {!editing && w && (
        <>
          <section className="rounded-card bg-card p-5">
            <div className="flex items-start gap-3">
              <div className="flex-1">
                <h2 className="font-display text-3xl text-fp-ink">{w.label}</h2>
                <p className="mt-1 text-sm text-fp-ink-2">
                  From {shortDate(w.starts_on)}
                  {w.match_days.length > 0 && ` · match days ${w.match_days.map(shortDate).join(', ')}`}
                  {w.finals_on && ` · finals ${shortDate(w.finals_on)}`} · award level {w.award_level}%
                </p>
                <p className="mt-1 text-[13px] text-fp-ink-3">
                  Counts weekly sessions in the 6 weeks before match day 1, match days and finals day, at each player&apos;s STAY team.
                </p>
              </div>
              {isLead && (
                <button type="button" onClick={() => setEditing(w)} className="rounded-lg p-2 text-fp-ink-2 hover:bg-[#F4F4F2]" aria-label="Change window">
                  <Pencil className="h-4 w-4" />
                </button>
              )}
            </div>
          </section>
          <Awards window={w} />
          <Votes window={w} isLead={isLead} />
        </>
      )}

      {!editing && windows.length === 0 && (
        <p className="rounded-card bg-card p-5 text-[15px] text-fp-ink-2">No windows yet. The programme lead adds them here.</p>
      )}

      <GrandFinale years={Array.from(new Set(windows.map((x) => Number(x.starts_on.slice(0, 4))))).sort()} />
    </div>
  )
}

function WindowForm({ initial, onDone }: { initial: StayWindow | null; onDone: () => void }) {
  const db = useMemo(() => untyped(createClient()), [])
  const router = useRouter()
  const toast = useToast()
  const [label, setLabel] = useState(initial?.label || '')
  const [starts, setStarts] = useState(initial?.starts_on || '')
  const [days, setDays] = useState<string[]>(initial?.match_days || [])
  const [newDay, setNewDay] = useState('')
  const [finals, setFinals] = useState(initial?.finals_on || '')
  const [level, setLevel] = useState(String(initial?.award_level ?? 80))
  const [busy, setBusy] = useState(false)
  const [delOpen, setDelOpen] = useState(false)

  async function save() {
    setBusy(true)
    const { error } = await db.rpc('save_stay_window', {
      p_id: initial?.id || null,
      p_label: label,
      p_starts_on: starts || null,
      p_match_days: days,
      p_finals_on: finals || null,
      p_award_level: Number(level),
    })
    setBusy(false)
    if (error) return toast.error(msg(error))
    toast.success('Window saved')
    onDone()
    router.refresh()
  }

  return (
    <section className="space-y-3 rounded-card bg-card p-5">
      <h2 className="text-[17px] font-bold text-fp-ink">{initial ? 'Change window' : 'New window'}</h2>
      <label className="block space-y-1">
        <span className="text-[13px] font-semibold text-fp-ink-2">Name</span>
        <input value={label} onChange={(e) => setLabel(e.target.value)} maxLength={60} placeholder="Window 1" className={field} />
      </label>
      <div className="grid grid-cols-2 gap-2">
        <label className="space-y-1">
          <span className="text-[13px] font-semibold text-fp-ink-2">Starts</span>
          <input type="date" value={starts} onChange={(e) => setStarts(e.target.value)} className={field} />
        </label>
        <label className="space-y-1">
          <span className="text-[13px] font-semibold text-fp-ink-2">Finals day</span>
          <input type="date" value={finals} onChange={(e) => setFinals(e.target.value)} className={field} />
        </label>
      </div>
      <div className="space-y-1">
        <span className="text-[13px] font-semibold text-fp-ink-2">Match days</span>
        <div className="flex flex-wrap gap-2">
          {days.map((d) => (
            <span key={d} className="inline-flex items-center gap-1 rounded-full bg-[#F4F4F2] py-1.5 pl-3 pr-1.5 text-sm font-semibold text-fp-ink">
              {shortDate(d)}
              <button type="button" aria-label={`Remove ${d}`} onClick={() => setDays(days.filter((x) => x !== d))} className="rounded-full p-1 text-fp-ink-2 hover:bg-white">
                <X className="h-3.5 w-3.5" />
              </button>
            </span>
          ))}
        </div>
        <div className="flex gap-2">
          <input type="date" value={newDay} onChange={(e) => setNewDay(e.target.value)} className={field} />
          <button
            type="button"
            className={light}
            disabled={!newDay}
            onClick={() => {
              setDays(Array.from(new Set([...days, newDay])).sort())
              setNewDay('')
            }}
          >
            Add
          </button>
        </div>
      </div>
      <label className="block space-y-1">
        <span className="text-[13px] font-semibold text-fp-ink-2">Award level (% of sessions)</span>
        <input inputMode="numeric" value={level} onChange={(e) => setLevel(e.target.value.replace(/\D/g, '').slice(0, 3))} className={field} />
      </label>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={save} disabled={busy || !label || !starts} className={dark}>
          {busy && <Loader2 className="h-4 w-4 animate-spin" />} Save window
        </button>
        <button type="button" onClick={onDone} className={light}>
          Cancel
        </button>
        {initial && (
          <button type="button" onClick={() => setDelOpen(true)} className={`${light} text-status-absent`}>
            <Trash2 className="h-4 w-4" /> Delete
          </button>
        )}
      </div>
      {initial && (
        <ConfirmDialog
          open={delOpen}
          onOpenChange={setDelOpen}
          title={`Delete ${initial.label}?`}
          description="The window, its huddle ticks and captain votes are removed. Attendance, points and roles stay."
          confirmLabel="Delete window"
          onConfirm={async () => {
            const { error } = await db.rpc('delete_stay_window', { p_id: initial.id })
            setDelOpen(false)
            if (error) return toast.error(msg(error))
            toast.success('Window deleted')
            onDone()
            router.refresh()
          }}
        />
      )}
    </section>
  )
}

function csv(rows: (string | number | null)[][]) {
  return rows.map((r) => r.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(',')).join('\n')
}

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv' }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  URL.revokeObjectURL(url)
}

function Awards({ window: w }: { window: StayWindow }) {
  const db = useMemo(() => untyped(createClient()), [])
  const [rows, setRows] = useState<StayAwardRow[] | null>(null)
  const [all, setAll] = useState(false)
  useEffect(() => {
    setRows(null)
    db.rpc('stay_window_awards', { p_window_id: w.id }).then(({ data }) => setRows((data as StayAwardRow[]) || []))
  }, [db, w.id])
  const winners = (rows || []).filter((r) => r.award)
  const shown = all ? rows || [] : winners

  return (
    <section className="space-y-3 rounded-card bg-card p-5">
      <div className="flex items-center gap-2">
        <Award className="h-5 w-5 text-primary" />
        <h2 className="flex-1 text-[17px] font-bold text-fp-ink">Window awards</h2>
        {winners.length > 0 && (
          <button
            type="button"
            className="inline-flex items-center gap-1 text-[13px] font-semibold text-fp-ink"
            onClick={() =>
              download(
                `${w.label} awards.csv`,
                csv([['Name', 'Team', 'Sessions', 'Attended', 'Reached level', 'Roles'], ...winners.map((r) => [r.name, r.team_name, r.sessions, r.attended, r.reached ? 'yes' : 'no', r.roles])])
              )
            }
          >
            <Download className="h-4 w-4" /> CSV
          </button>
        )}
      </div>
      <p className="text-sm text-fp-ink-2">
        Everyone who reached {w.award_level}% of the sessions or took a role, for certificates and badges. Worked out from check-ins and the role log.
      </p>
      {rows === null ? (
        <Loader2 className="h-5 w-5 animate-spin text-fp-ink-3" />
      ) : rows.length === 0 ? (
        <p className="text-sm text-fp-ink-2">No players in STAY teams yet.</p>
      ) : (
        <>
          <p className="text-sm font-semibold text-fp-ink">
            {winners.length} of {rows.length} players so far
          </p>
          <ul className="divide-y divide-[#EDEDEB] rounded-xl bg-[#FAFAF8]">
            {shown.map((r) => (
              <li key={r.player_id} className="flex items-center gap-3 px-3 py-2.5 text-sm">
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold text-fp-ink">{r.name}</span>
                  <span className="block truncate text-[12px] text-fp-ink-2">
                    {r.team_name} · {r.attended} of {r.sessions} sessions{r.roles ? ` · ${r.roles} role${r.roles > 1 ? 's' : ''}` : ''}
                  </span>
                </span>
                {r.award ? (
                  <span className="rounded-full bg-status-present/10 px-2 py-0.5 text-[12px] font-bold text-status-present">
                    {r.reached ? 'Award' : 'Role'}
                  </span>
                ) : (
                  <span className="text-[12px] text-fp-ink-3">needs {Math.max(0, r.needed - r.attended)} more</span>
                )}
              </li>
            ))}
          </ul>
          <button type="button" onClick={() => setAll(!all)} className="text-[13px] font-semibold text-fp-ink-2">
            {all ? 'Show award winners only' : 'Show everyone'}
          </button>
        </>
      )}
    </section>
  )
}

function Votes({ window: w, isLead }: { window: StayWindow; isLead: boolean }) {
  const db = useMemo(() => untyped(createClient()), [])
  const router = useRouter()
  const toast = useToast()
  const [totals, setTotals] = useState<StayVoteTotal[] | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    db.rpc('stay_vote_totals', { p_window_id: w.id }).then(({ data }) => setTotals((data as StayVoteTotal[]) || []))
  }, [db, w.id, w.votes_open])

  async function toggle() {
    setBusy(true)
    const { error } = await db.rpc('set_stay_votes_open', { p_window_id: w.id, p_open: !w.votes_open })
    setBusy(false)
    if (error) return toast.error(msg(error))
    toast.success(w.votes_open ? 'Voting closed' : 'Voting open: captains see it in the app')
    router.refresh()
  }

  return (
    <section className="space-y-3 rounded-card bg-card p-5">
      <div className="flex items-center gap-2">
        <Vote className="h-5 w-5 text-primary" />
        <h2 className="flex-1 text-[17px] font-bold text-fp-ink">Captain votes</h2>
        <span className={`rounded-full px-2 py-0.5 text-[12px] font-bold ${w.votes_open ? 'bg-status-present/10 text-status-present' : 'bg-[#F4F4F2] text-fp-ink-2'}`}>
          {w.votes_open ? 'Open' : 'Closed'}
        </span>
      </div>
      <p className="text-sm text-fp-ink-2">
        Captains (anyone with a captain role this window) vote in the family app for best STAY buddy and best teammate. Who voted for whom stays private.
      </p>
      {VOTE_AWARDS.map((a) => {
        const list = (totals || []).filter((t) => t.award === a.key)
        return (
          <div key={a.key}>
            <p className="text-sm font-bold text-fp-ink">
              {a.label}
              {list[0] && <span className="ml-2 font-normal text-fp-ink-2">{list[0].voted} of {list[0].captains} captains voted</span>}
            </p>
            {list.length === 0 ? (
              <p className="text-sm text-fp-ink-3">No votes yet.</p>
            ) : (
              <ul className="mt-1 space-y-1 text-sm">
                {list.map((t) => (
                  <li key={t.player_id} className="flex justify-between">
                    <span className="text-fp-ink">
                      {t.name} <span className="text-fp-ink-2">· {t.team_name}</span>
                    </span>
                    <span className="font-bold text-fp-ink">{t.votes}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )
      })}
      {isLead && (
        <button type="button" onClick={toggle} disabled={busy} className={w.votes_open ? light : dark}>
          {busy && <Loader2 className="h-4 w-4 animate-spin" />} {w.votes_open ? 'Close voting' : 'Open voting'}
        </button>
      )}
    </section>
  )
}

function GrandFinale({ years }: { years: number[] }) {
  const db = useMemo(() => untyped(createClient()), [])
  const [year, setYear] = useState(years[years.length - 1])
  const [rows, setRows] = useState<{ player_id: string; name: string; team_name: string; windows: number }[] | null>(null)
  useEffect(() => {
    if (!year) return
    db.rpc('stay_grand_finale', { p_year: year }).then(({ data }) => setRows((data as typeof rows) || []))
  }, [db, year])
  if (!year) return null
  return (
    <section className="space-y-3 rounded-card bg-card p-5">
      <div className="flex items-center gap-2">
        <h2 className="flex-1 text-[17px] font-bold text-fp-ink">Grand Finale list</h2>
        {years.length > 1 && (
          <select value={year} onChange={(e) => setYear(Number(e.target.value))} className="h-9 rounded-lg border border-[#DADADA] px-2 text-sm">
            {years.map((y) => (
              <option key={y}>{y}</option>
            ))}
          </select>
        )}
      </div>
      <p className="text-sm text-fp-ink-2">Players who reached the award level in every window of {year}.</p>
      {rows === null ? (
        <Loader2 className="h-5 w-5 animate-spin text-fp-ink-3" />
      ) : rows.length === 0 ? (
        <p className="text-sm text-fp-ink-3">Nobody yet.</p>
      ) : (
        <ul className="space-y-1 text-sm">
          {rows.map((r) => (
            <li key={r.player_id} className="text-fp-ink">
              {r.name} <span className="text-fp-ink-2">· {r.team_name}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
