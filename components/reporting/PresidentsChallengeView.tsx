import Link from 'next/link'
import { StatTile } from '@/components/fp'
import { GRANT_END, GRANT_START, type AttendanceBlock, type PresidentsChallengeReport } from '@/lib/presidentsChallenge'
import { PrintButton } from './PrintButton'

function longDate(d: string) {
  return new Intl.DateTimeFormat('en-SG', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${d}T00:00:00Z`))
}

function Card({ title, children, note }: { title: string; children: React.ReactNode; note?: string }) {
  return (
    <section className="rounded-card bg-card p-5 print:break-inside-avoid print:border print:border-[#DDD]">
      <h2 className="mb-3 text-[17px] font-bold text-fp-ink">{title}</h2>
      {children}
      {note && <p className="mt-3 text-xs text-fp-ink-3">{note}</p>}
    </section>
  )
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-[#EDEDED] py-2 text-sm last:border-b-0">
      <span className="text-fp-ink-2">{label}</span>
      <span className="font-semibold text-fp-ink">{value}</span>
    </div>
  )
}

function Attendance({ a }: { a: AttendanceBlock }) {
  return (
    <>
      <Row label="Attendance" value={a.rate == null ? '–' : `${a.rate}%`} />
      <Row label="Times attended" value={a.attended} />
      <Row label="Times expected (attended + missed)" value={a.records} />
      <Row label="Champions who came at least once" value={a.children} />
    </>
  )
}

const pct = (n: number, d: number) => (d ? `${Math.round((n / d) * 100)}%` : '–')

/** Totals only, no names, so it can go straight to the grant. Print or save as PDF. */
export function PresidentsChallengeView({ report, today }: { report: PresidentsChallengeReport; today: string }) {
  const c = report.champions
  const s = report.surveys
  const r = report.retention
  const ranges: [string, string, string][] = [
    ['Grant so far', GRANT_START, today < GRANT_END ? today : GRANT_END],
    ['Whole grant', GRANT_START, GRANT_END],
    ['This year', `${today.slice(0, 4)}-01-01`, today],
  ]
  const order = ['under 8', '8 to 9', '10 to 11', '12 and over']
  const ages = order.filter((b) => c.by_age[b]).map((b) => [b, c.by_age[b]] as const)

  return (
    <div className="mx-auto max-w-4xl space-y-4 print:max-w-none">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[13px] font-semibold text-fp-ink-2">President&apos;s Challenge report · Champions programme</p>
          <h1 className="font-display text-4xl text-fp-ink md:text-5xl">
            {longDate(report.from)} to {longDate(report.to)}
          </h1>
        </div>
        <div className="print:hidden">
          <PrintButton />
        </div>
      </div>

      <form className="flex flex-wrap items-end gap-2 rounded-card bg-card p-4 print:hidden" action="/reporting/presidents-challenge">
        <label className="space-y-1">
          <span className="block text-[13px] font-semibold text-fp-ink-2">From</span>
          <input type="date" name="from" defaultValue={report.from} className="h-11 rounded-xl border border-[#DADADA] bg-white px-3 text-base text-fp-ink" />
        </label>
        <label className="space-y-1">
          <span className="block text-[13px] font-semibold text-fp-ink-2">To</span>
          <input type="date" name="to" defaultValue={report.to} className="h-11 rounded-xl border border-[#DADADA] bg-white px-3 text-base text-fp-ink" />
        </label>
        <button type="submit" className="h-11 rounded-xl bg-primary px-4 text-sm font-bold text-white">
          Show
        </button>
        <div className="flex flex-wrap gap-2">
          {ranges.map(([label, f, t]) => (
            <Link key={label} href={`/reporting/presidents-challenge?from=${f}&to=${t}`} className="flex h-11 items-center rounded-xl border border-[#DADADA] px-3 text-sm font-semibold text-fp-ink">
              {label}
            </Link>
          ))}
        </div>
      </form>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatTile label="Champions in this period" value={c.in_range} hint={`${c.on_end_date} on ${longDate(report.to)}`} tone="dark" />
        <StatTile label="Training attendance" value={report.training.rate == null ? '–' : `${report.training.rate}%`} hint={`${report.training.attended} times`} />
        <StatTile label="Study time attendance" value={report.study.rate == null ? '–' : `${report.study.rate}%`} hint={`${report.study.attended} times`} />
        <StatTile label="Still with us after a year" value={pct(r.still_flagged, r.started_a_year_before)} hint={`${r.still_flagged} of ${r.started_a_year_before}`} />
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Card title="Champions">
          <Row label="In the programme at any time in this period" value={c.in_range} />
          <Row label="Joined in this period" value={c.started_in_range} />
          <Row label="Left in this period" value={c.left_in_range} />
          <Row label={`In the programme on ${longDate(report.to)}`} value={c.on_end_date} />
          {ages.map(([band, n]) => (
            <Row key={band} label={`Aged ${band}`} value={n} />
          ))}
        </Card>
        <Card title="Still with us after a year" note="Champions who joined at least a year before the end date.">
          <Row label="Joined a year or more before" value={r.started_a_year_before} />
          <Row label="Still in the programme" value={`${r.still_flagged} (${pct(r.still_flagged, r.started_a_year_before)})`} />
          <Row label="Came to a session in the last 60 days" value={`${r.came_in_last_60_days} (${pct(r.came_in_last_60_days, r.started_a_year_before)})`} />
        </Card>
        <Card title="Training" note="Only sessions while each child was a Champion. Includes records from the old attendance system.">
          <Attendance a={report.training} />
        </Card>
        <Card title="Study time">
          <Attendance a={report.study} />
        </Card>
        <Card title="Survey change (pre and post)" note="Average of the 1 to 5 answers on surveys marked Pre and Post, for Champions who answered both in this period.">
          <Row label="Answered a pre survey" value={s.pre_answered} />
          <Row label="Answered a post survey" value={s.post_answered} />
          <Row label="Answered both" value={s.both} />
          <Row label="Average before → after" value={s.both ? `${Number(s.pre_average).toFixed(1)} → ${Number(s.post_average).toFixed(1)}` : '–'} />
          <Row label="Went up" value={`${s.improved} (${pct(s.improved, s.both)})`} />
          <Row label="Stayed the same" value={s.same} />
          <Row label="Went down" value={s.lower} />
        </Card>
      </div>
      <p className="text-xs text-fp-ink-3">Totals only. No child is named in this report.</p>
    </div>
  )
}
