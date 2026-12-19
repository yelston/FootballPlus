import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { differenceInYears, format, subDays } from 'date-fns'
import { ChevronLeft } from 'lucide-react'
import { getCurrentUser } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { untyped } from '@/lib/checkin/db'
import { PlayerReview } from '@/components/reviews/PlayerReview'
import { niceDate, type ReviewEntry } from '@/lib/reviews'

export const dynamic = 'force-dynamic'

type PlayerRow = {
  id: string
  firstName: string
  lastName: string
  preferredName: string | null
  dob: string
  positions: string[] | null
  dominantFoot: string | null
  jerseyNumber: number | null
  dateJoined: string | null
  player_teams: { teams: { name: string } | null }[]
}

/** One player's particulars, the review form and past reviews. */
export default async function PlayerReviewPage({ params }: { params: { playerId: string } }) {
  const user = await getCurrentUser()
  if (!user) redirect('/login')
  const db = untyped(createClient())
  const since = format(subDays(new Date(), 90), 'yyyy-MM-dd')
  const [{ data: player }, { data: history }, { data: canReview }, { data: att }] = await Promise.all([
    db
      .from('players')
      .select('id, firstName, lastName, preferredName, dob, positions, dominantFoot, jerseyNumber, dateJoined, player_teams(teams(name))')
      .eq('id', params.playerId)
      .maybeSingle(),
    db.rpc('player_review_history', { p_player_id: params.playerId }),
    db.rpc('can_review_player', { p_player_id: params.playerId }),
    db.from('attendance').select('status').eq('playerId', params.playerId).gte('date', since),
  ])
  const p = player as PlayerRow | null
  if (!p) notFound()

  const rows = (att || []) as { status: string | null }[]
  const attended = rows.filter((r) => (r.status ?? 'attended') === 'attended').length
  const teams = p.player_teams.map((t) => t.teams?.name).filter(Boolean).join(', ')
  const particulars: [string, string][] = [
    ['Age', `${differenceInYears(new Date(), new Date(p.dob))}`],
    ['Team', teams || 'None'],
    ['Position', (p.positions || []).join(', ') || 'Not set'],
    ['Strong foot', p.dominantFoot || 'Not set'],
    ['Shirt', p.jerseyNumber != null ? `${p.jerseyNumber}` : 'Not set'],
    ['Joined', p.dateJoined ? niceDate(p.dateJoined) : 'Not set'],
    ['Last 90 days', rows.length ? `${attended} of ${rows.length} sessions` : 'No sessions'],
  ]

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Link href="/reviews" className="inline-flex items-center gap-1 text-sm font-semibold text-fp-ink-2">
        <ChevronLeft className="h-4 w-4" /> Reviews
      </Link>
      <div>
        <p className="text-[13px] font-semibold text-fp-ink-2">Coach review</p>
        <h1 className="font-display text-4xl text-fp-ink md:text-5xl">
          {p.firstName} {p.lastName}
        </h1>
        {p.preferredName && <p className="text-[15px] text-fp-ink-2">Goes by {p.preferredName}</p>}
      </div>
      <section className="rounded-card bg-card p-5">
        <h2 className="mb-2 text-[17px] font-bold text-fp-ink">Particulars</h2>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-2 sm:grid-cols-3">
          {particulars.map(([k, v]) => (
            <div key={k}>
              <dt className="text-[12px] font-semibold uppercase tracking-wide text-fp-ink-3">{k}</dt>
              <dd className="text-[15px] font-semibold text-fp-ink">{v}</dd>
            </div>
          ))}
        </dl>
        <Link href={`/players/${p.id}`} className="mt-3 inline-block text-sm font-semibold text-primary">
          Full profile
        </Link>
      </section>
      <PlayerReview playerId={p.id} history={(history || []) as ReviewEntry[]} canReview={!!canReview} />
    </div>
  )
}
