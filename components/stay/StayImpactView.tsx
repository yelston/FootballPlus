'use client'

import { useMemo, useState } from 'react'
import { Download, Loader2 } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { untyped } from '@/lib/checkin/db'
import { useToast } from '@/components/ui/toast'
import type { StayImpact } from '@/lib/stay'

function Tile({ label, value, note }: { label: string; value: string | number; note?: string }) {
  return (
    <div className="rounded-card bg-card p-4">
      <p className="text-[13px] font-semibold text-fp-ink-2">{label}</p>
      <p className="mt-1 font-display text-4xl text-fp-ink">{value}</p>
      {note && <p className="mt-0.5 text-[12px] text-fp-ink-3">{note}</p>}
    </div>
  )
}

/** STAY impact dashboard (049): group figures only, plus an anonymised export for the lead. */
export function StayImpactView({ impact, isLead }: { impact: StayImpact; isLead: boolean }) {
  const db = useMemo(() => untyped(createClient()), [])
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const share = impact.three_months ? Math.round((100 * impact.up_3_after_3m) / impact.three_months) : null

  async function exportCsv() {
    setBusy(true)
    const { data, error } = await db.rpc('stay_impact_export')
    setBusy(false)
    if (error) return toast.error("Couldn't make the export.")
    const rows = (data || []) as Record<string, string | number | null>[]
    const head = ['code', 'age_group', 'got_started_month', 'sessions_attended', 'roles', 'shoutouts', 'checks', 'first_score', 'latest_score', 'change', 'months_between']
    const text = [head.join(','), ...rows.map((r) => head.map((h) => r[h] ?? '').join(','))].join('\n')
    const url = URL.createObjectURL(new Blob([text], { type: 'text/csv' }))
    const a = document.createElement('a')
    a.href = url
    a.download = 'STAY impact (anonymised).csv'
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        <Tile label="Players" value={impact.players} note={`${impact.teams} STAY teams`} />
        <Tile label="Attendance" value={impact.attendance_8w == null ? '–' : `${impact.attendance_8w}%`} note={`last 8 weeks · ${impact.sessions_8w} sessions`} />
        <Tile label="Up 3+ WEMWBS points" value={share == null ? '–' : `${share}%`} note={`of ${impact.three_months} players with 3+ months between checks`} />
        <Tile label="Wellbeing checks" value={impact.with_check} note="players with at least one" />
        <Tile label="Got started" value={impact.got_started} note="first STAY session marked" />
        <Tile label="Open follow-ups" value={impact.open_followups} note="missed sessions or wellbeing" />
        <Tile label="Roles taken" value={impact.roles} note="last 12 months" />
        <Tile label="Shout-outs" value={impact.shoutouts} note="last 12 months" />
      </div>
      <section className="space-y-2 rounded-card bg-card p-5">
        <h2 className="text-[17px] font-bold text-fp-ink">Anonymised export</h2>
        <p className="text-sm text-fp-ink-2">
          One row per player under a code, never a name: age group, month they started, sessions, roles, shout-outs and WEMWBS first, latest and
          change. For the board, donors and Warwick.
        </p>
        {isLead ? (
          <button type="button" onClick={exportCsv} disabled={busy} className="inline-flex h-11 items-center gap-2 rounded-xl bg-fp-ink px-4 text-sm font-bold text-white disabled:opacity-50">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />} Download CSV
          </button>
        ) : (
          <p className="text-[13px] text-fp-ink-3">Only the programme lead can download it.</p>
        )}
      </section>
    </div>
  )
}
