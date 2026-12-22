'use client'

import { LeagueShell } from '@/components/league/LeagueShell'
import { RefereeDay } from '@/components/league/LinkGames'

/** The referees' shared match-day link (048): results and character scores, no login. */
export default function RefereePage({ params }: { params: { token: string } }) {
  const ok = /^[0-9a-f-]{36}$/i.test(params.token)
  return (
    <LeagueShell>
      {ok ? (
        <RefereeDay token={params.token} />
      ) : (
        <div className="rounded-card bg-card p-5">
          <h1 className="font-display text-3xl text-fp-ink">Link not recognised</h1>
          <p className="mt-2 text-[15px] text-fp-ink-2">Ask the league coordinator for the referees&apos; link again.</p>
        </div>
      )}
    </LeagueShell>
  )
}
