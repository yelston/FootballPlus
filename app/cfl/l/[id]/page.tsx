import { createClient } from '@/lib/supabase/server'
import { untyped } from '@/lib/checkin/db'
import { LeagueShell } from '@/components/league/LeagueShell'
import { PublicLeague, type PublicLeagueData } from '@/components/league/PublicLeague'

export const dynamic = 'force-dynamic'

/** The league page anyone can open (048): fixtures, results, tables, Player of the Day. No login. */
export default async function PublicLeaguePage({ params }: { params: { id: string } }) {
  const ok = /^[0-9a-f-]{36}$/i.test(params.id)
  const { data } = ok ? await untyped(createClient()).rpc('league_public', { p_league_id: params.id }) : { data: null }
  const league = data as PublicLeagueData | null
  return (
    <LeagueShell>
      {league ? (
        <PublicLeague data={league} />
      ) : (
        <div className="rounded-card bg-card p-5">
          <h1 className="font-display text-3xl text-fp-ink">League page not found</h1>
          <p className="mt-2 text-[15px] text-fp-ink-2">Check the link, or ask your team manager for it.</p>
        </div>
      )}
    </LeagueShell>
  )
}
