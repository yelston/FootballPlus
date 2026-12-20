import Link from 'next/link'
import { ChevronLeft } from 'lucide-react'
import { requireAdmin } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { untyped } from '@/lib/checkin/db'
import { PointRulesEditor } from '@/components/points/PointRulesEditor'
import type { PointRule } from '@/lib/points'

export const dynamic = 'force-dynamic'

/** Admins: what each thing is worth, which are switched on, and the streak length. */
export default async function PointSettingsPage() {
  await requireAdmin()
  const db = untyped(createClient())
  const [{ data: rules }, { data: settings }] = await Promise.all([
    db.from('point_rules').select('*').order('sort_order'),
    db.from('app_settings').select('streak_length').maybeSingle(),
  ])
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <Link href="/points" className="inline-flex items-center gap-1 text-sm font-semibold text-fp-ink-2">
        <ChevronLeft className="h-4 w-4" /> Points
      </Link>
      <h1 className="font-display text-4xl text-fp-ink md:text-5xl">Point values</h1>
      <PointRulesEditor
        rules={(rules || []) as PointRule[]}
        streakLength={(settings as { streak_length: number } | null)?.streak_length ?? 4}
      />
    </div>
  )
}
