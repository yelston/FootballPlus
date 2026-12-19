import { createClient } from '@/lib/supabase/server'
import { untyped } from '@/lib/checkin/db'
import { StaffTab, type StaffWeeklyMetricRow } from '@/components/reporting/StaffTab'

/** Old Reporting > Staff tab (staff_weekly_metrics), moved to Legacy (19 Dec). Read-only. */
export default async function LegacyStaffMetricsPage() {
  const { data } = await untyped(createClient()).from('staff_weekly_metrics').select('*').order('sort_order')
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold">Staff weekly metrics</h1>
        <p className="text-muted-foreground">Weekly staff numbers, from the old Reports page.</p>
      </div>
      <StaffTab initialRows={(data || []) as StaffWeeklyMetricRow[]} canEdit={false} />
    </div>
  )
}
