import { requireRole } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { untyped } from '@/lib/checkin/db'
import { todayInSingapore } from '@/lib/checkin/time'
import { MonthlyReportView } from '@/components/reporting/MonthlyReportView'
import { type MonthlyReport, monthLabel } from '@/lib/monthlyReport'

export const dynamic = 'force-dynamic'

/**
 * Monthly impact report (031). Past months come from the saved copy made on the 1st;
 * the current month (or a month never saved) is worked out live.
 */
export default async function MonthlyReportPage({ searchParams }: { searchParams: { m?: string } }) {
  await requireRole(['admin', 'board', 'staff'])
  const thisMonth = todayInSingapore().slice(0, 7)
  const asked = /^\d{4}-\d{2}$/.test(searchParams.m || '') ? (searchParams.m as string) : null
  // Default: last month, the one the report was made for.
  const [y, mo] = thisMonth.split('-').map(Number)
  const last = new Date(Date.UTC(y, mo - 2, 1)).toISOString().slice(0, 7)
  const key = asked && asked <= thisMonth ? asked : last

  const db = untyped(createClient())
  const { data: saved } = await db
    .from('monthly_reports')
    .select('data, generated_at')
    .eq('month', `${key}-01`)
    .maybeSingle()

  let report = (saved?.data as MonthlyReport | undefined) || null
  let status = saved
    ? `Saved ${new Intl.DateTimeFormat('en-SG', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Singapore' }).format(new Date(saved.generated_at))}`
    : ''
  if (!report) {
    const { data, error } = await db.rpc('report_month', { p_month: `${key}-01` })
    if (error || !data) {
      return (
        <div className="mx-auto max-w-xl rounded-card bg-card p-5">
          <p className="font-display text-2xl text-fp-ink">Report not ready</p>
          <p className="mt-1 text-sm text-fp-ink-2">The monthly report needs a database update (031) before it can show.</p>
        </div>
      )
    }
    report = data as MonthlyReport
    status = key === thisMonth ? `${monthLabel(key)} so far, updated live` : 'Worked out live'
  }

  return <MonthlyReportView report={report} monthKey={key} status={status} canGoForward={key < thisMonth} />
}
