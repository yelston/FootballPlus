import Link from 'next/link'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { StatTile } from '@/components/fp'
import { type MonthlyReport, monthLabel, pct, rate, shiftMonth } from '@/lib/monthlyReport'
import { PrintButton } from './PrintButton'

function change(now: number, before: number) {
  if (before === 0) return now > 0 ? 'New this month' : 'No change'
  const d = Math.round(((now - before) / before) * 100)
  if (d === 0) return 'Same as last month'
  return `${d > 0 ? '+' : ''}${d}% on last month`
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-card bg-card p-5 print:break-inside-avoid print:border print:border-[#DDD]">
      <h2 className="mb-3 text-[17px] font-bold text-fp-ink">{title}</h2>
      {children}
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

/** Monthly impact report (031): totals only, for staff and the board. */
export function MonthlyReportView({
  report,
  monthKey,
  status,
  canGoForward,
}: {
  report: MonthlyReport
  monthKey: string
  status: string
  canGoForward: boolean
}) {
  const t = report.totals
  const p = report.previous
  const attendance = rate(t.checkins, t.absences)
  const appIns = t.by_qr + t.by_hand
  const qrShare = pct(t.by_qr, appIns)
  const retained = pct(report.retention.still, report.retention.cohort)
  const c = report.champions
  const studyRate = rate(c.study_checkins, c.study_absences)
  const teams = report.teams.filter((x) => x.sessions > 0 || x.checkins > 0 || x.absences > 0)

  return (
    <div className="mx-auto max-w-5xl space-y-4 print:max-w-none">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[13px] font-semibold text-fp-ink-2">Monthly impact report</p>
          <h1 className="font-display text-4xl text-fp-ink md:text-5xl">{monthLabel(monthKey)}</h1>
          <p className="mt-1 text-[13px] text-fp-ink-3">{status}</p>
        </div>
        <div className="flex items-center gap-2 print:hidden">
          <Link
            href={`/reporting/monthly?m=${shiftMonth(monthKey, -1)}`}
            aria-label="Previous month"
            className="flex h-11 w-11 items-center justify-center rounded-xl border border-[#DADADA] bg-card text-fp-ink"
          >
            <ChevronLeft className="h-5 w-5" />
          </Link>
          {canGoForward ? (
            <Link
              href={`/reporting/monthly?m=${shiftMonth(monthKey, 1)}`}
              aria-label="Next month"
              className="flex h-11 w-11 items-center justify-center rounded-xl border border-[#DADADA] bg-card text-fp-ink"
            >
              <ChevronRight className="h-5 w-5" />
            </Link>
          ) : (
            <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-[#EDEDED] text-fp-ink-3">
              <ChevronRight className="h-5 w-5" />
            </span>
          )}
          <PrintButton />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatTile label="Sessions" value={t.sessions} hint={change(t.sessions, p.sessions)} />
        <StatTile label="Players who came" value={t.players} hint={change(t.players, p.players)} />
        <StatTile label="Check-ins" value={t.checkins} hint={change(t.checkins, p.checkins)} />
        <StatTile
          label="Attendance"
          value={attendance == null ? '–' : `${attendance}%`}
          hint={`${t.absences} absent · ${t.excused} with a reason`}
          tone="dark"
        />
      </div>

      <Card title="By team">
        {teams.length === 0 ? (
          <p className="text-sm text-fp-ink-2">No sessions this month.</p>
        ) : (
          <div className="-mx-5 overflow-x-auto">
            <table className="w-full min-w-[560px] text-sm">
              <thead>
                <tr className="border-b border-[#EDEDED] text-left text-xs font-bold uppercase tracking-wide text-fp-ink-3">
                  <th className="px-5 py-2">Team</th>
                  <th className="px-2 py-2 text-right">Sessions</th>
                  <th className="px-2 py-2 text-right">Players</th>
                  <th className="px-2 py-2 text-right">Check-ins</th>
                  <th className="px-2 py-2 text-right">Attendance</th>
                  <th className="px-5 py-2 text-right">vs last month</th>
                </tr>
              </thead>
              <tbody>
                {teams.map((x) => {
                  const r = rate(x.checkins, x.absences)
                  const d = x.checkins - x.prev_checkins
                  return (
                    <tr key={x.id} className="border-b border-[#EDEDED] last:border-b-0">
                      <td className="whitespace-nowrap px-5 py-2.5 font-semibold text-fp-ink">{x.name}</td>
                      <td className="px-2 py-2.5 text-right">{x.sessions}</td>
                      <td className="px-2 py-2.5 text-right">
                        {x.players}
                        {x.roster > 0 && <span className="text-fp-ink-3"> / {x.roster}</span>}
                      </td>
                      <td className="px-2 py-2.5 text-right">{x.checkins}</td>
                      <td className="px-2 py-2.5 text-right">{r == null ? '–' : `${r}%`}</td>
                      <td className={`px-5 py-2.5 text-right ${d < 0 ? 'text-status-absent' : 'text-fp-ink-2'}`}>
                        {d > 0 ? `+${d}` : d}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-3 text-xs text-fp-ink-3">Players shows who came at least once, out of the team list.</p>
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        <Card title="Staying with us">
          <Row label="New players joined" value={report.new_players} />
          <Row
            label="Still coming a year on"
            value={retained == null ? 'Not enough history yet' : `${retained}% (${report.retention.still} of ${report.retention.cohort})`}
          />
          <p className="mt-2 text-xs text-fp-ink-3">
            Of the players who came in {monthLabel(shiftMonth(monthKey, -12))}, how many came at least once in the 3
            months up to the end of {monthLabel(monthKey)}.
          </p>
        </Card>

        <Card title="Follow-ups">
          <Row label="Missed 2 in a row (opened)" value={report.follow_ups.opened} />
          <Row label="Followed up (closed)" value={report.follow_ups.closed} />
          <Row label="Still open today" value={report.follow_ups.open_now} />
        </Card>

        <Card title="Champions programme">
          <Row label="Champions" value={c.active} />
          <Row label="Study time sessions" value={c.study_sessions} />
          <Row label="Study time attendance" value={studyRate == null ? '–' : `${studyRate}% (${c.study_checkins} check-ins)`} />
          <Row label="Training check-ins by Champions" value={c.training_checkins} />
          <p className="mt-2 text-xs text-fp-ink-3">Totals only. Who is a Champion stays private to admins and mentors.</p>
        </Card>

        <Card title="How players checked in">
          <Row label="Scanned the QR" value={appIns ? `${t.by_qr} (${qrShare}%)` : t.by_qr} />
          <Row label="Checked in by a coach" value={t.by_hand} />
          <Row label="Recorded in the old app" value={t.old_app} />
        </Card>
      </div>
    </div>
  )
}
