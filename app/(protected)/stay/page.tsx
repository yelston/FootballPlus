import Link from 'next/link'
import { redirect } from 'next/navigation'
import { Award, BarChart3, ChevronRight, Users } from 'lucide-react'
import { getCurrentUser } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { untyped } from '@/lib/checkin/db'
import { todayInSingapore } from '@/lib/checkin/time'
import { StayPlayers, StaySetup, StaySummaryTiles } from '@/components/stay/StayAdmin'
import type { StayPlayer, StaySettings, StaySummary } from '@/lib/stay'

export const dynamic = 'force-dynamic'

/**
 * STAY in the Game (047), simple version: STAY teams are normal teams, so check-in, wellbeing faces,
 * points, roles, schedule and the league all work as for the academy. This page adds age groups,
 * get-started sessions and WEMWBS.
 */
export default async function StayPage() {
  const user = await getCurrentUser()
  if (!user) redirect('/login')
  if (user.role === 'board') redirect('/reporting/monthly')
  const db = untyped(createClient())
  const [{ data: players, error }, { data: summary }, { data: settingsRows }, { data: lead }] = await Promise.all([
    db.rpc('stay_players'),
    db.rpc('stay_wemwbs_summary'),
    db.rpc('stay_settings'),
    db.rpc('is_stay_lead'),
  ])
  if (error) {
    return (
      <div className="mx-auto max-w-xl rounded-card bg-card p-5">
        <p className="font-display text-2xl text-fp-ink">STAY not set up</p>
        <p className="mt-1 text-sm text-fp-ink-2">Run database update 047 first.</p>
      </div>
    )
  }
  const isAdmin = user.role === 'admin'
  const settings = ((settingsRows || []) as StaySettings[])[0]
  let teams: { id: string; name: string; is_stay: boolean }[] = []
  let staff: { id: string; name: string }[] = []
  if (isAdmin) {
    const [{ data: t }, { data: s }] = await Promise.all([
      db.from('teams').select('id, name, is_stay').order('name'),
      db.from('users').select('id, name, role').in('role', ['admin', 'coach', 'staff']).order('name'),
    ])
    teams = (t || []) as typeof teams
    staff = (s || []) as typeof staff
  }
  const s = ((summary || []) as StaySummary[])[0]

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div>
        <h1 className="font-display text-4xl text-fp-ink md:text-5xl">STAY in the Game</h1>
        <p className="mt-1 text-[15px] text-fp-ink-2">
          Ages 13 to 19. Age group is set by age on 1 January. A player&apos;s first check-in counts as their get-started session.
          {lead ? '' : ' WEMWBS names and scores are only shown to the programme lead.'}
        </p>
      </div>
      <nav className="grid gap-2 sm:grid-cols-3">
        {[
          { href: '/stay/windows', icon: Award, title: 'Windows and awards', sub: 'Dates, award lists, captain votes' },
          { href: '/stay/teams', icon: Users, title: 'Team points', sub: 'Bonuses, huddles, shout-outs' },
          { href: '/stay/impact', icon: BarChart3, title: 'Impact', sub: 'Dashboard and export' },
        ].map((l) => (
          <Link key={l.href} href={l.href} className="flex min-h-[64px] items-center gap-3 rounded-card bg-card px-4 py-3">
            <l.icon className="h-5 w-5 shrink-0 text-primary" />
            <span className="min-w-0 flex-1">
              <span className="block text-[15px] font-bold text-fp-ink">{l.title}</span>
              <span className="block truncate text-[12px] text-fp-ink-2">{l.sub}</span>
            </span>
            <ChevronRight className="h-4 w-4 text-fp-ink-3" />
          </Link>
        ))}
      </nav>
      {s && <StaySummaryTiles s={s} />}
      <StayPlayers players={(players || []) as StayPlayer[]} isLead={lead === true} today={todayInSingapore()} />
      {isAdmin && settings && <StaySetup teams={teams} staff={staff} settings={settings} />}
    </div>
  )
}
