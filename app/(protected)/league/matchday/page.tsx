import Link from 'next/link'
import { ChevronLeft } from 'lucide-react'
import { requireAdmin } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { untyped } from '@/lib/checkin/db'
import { AdminMatchDay } from '@/components/league/AdminMatchDay'

export const dynamic = 'force-dynamic'

/** League match day (048). Admins only. */
export default async function LeagueMatchDayPage() {
  await requireAdmin()
  const db = untyped(createClient())
  const { data: leagues } = await db.from('leagues').select('id, name').order('created_at', { ascending: false }).limit(1)
  const league = ((leagues || []) as { id: string; name: string }[])[0]
  if (!league) {
    return (
      <div className="mx-auto max-w-xl rounded-card bg-card p-5">
        <p className="font-display text-2xl text-fp-ink">League not set up</p>
      </div>
    )
  }
  const { data: rows } = await db.from('league_matches').select('match_date').eq('league_id', league.id).neq('status', 'cancelled')
  const days = Array.from(new Set(((rows || []) as { match_date: string }[]).map((r) => r.match_date))).sort()

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <Link href="/league/parts" className="inline-flex items-center gap-1 text-sm font-semibold text-fp-ink-2">
        <ChevronLeft className="h-4 w-4" /> Part I and Part II
      </Link>
      <AdminMatchDay leagueId={league.id} leagueName={league.name} days={days} />
    </div>
  )
}
