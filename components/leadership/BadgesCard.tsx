import Link from 'next/link'
import { Crown } from 'lucide-react'
import { BadgeList } from '@/components/leadership/BadgeList'
import type { Badge } from '@/lib/leadership'

/** Player profile: leadership badges (046), with a link to give a role. */
export function BadgesCard({ badges, playerId }: { badges: Badge[]; playerId: string }) {
  return (
    <section className="mt-4 rounded-card bg-card p-4">
      <div className="flex items-center gap-2">
        <Crown className="h-5 w-5 text-primary" />
        <h2 className="flex-1 text-[17px] font-bold text-fp-ink">Leadership</h2>
        <Link href={`/leaders?player=${playerId}`} className="text-sm font-semibold text-primary">
          Give a role
        </Link>
      </div>
      {badges.length === 0 ? (
        <p className="mt-2 text-sm text-fp-ink-2">No roles yet. Captain, buddy and young referee all count.</p>
      ) : (
        <div className="mt-3">
          <BadgeList badges={badges} />
        </div>
      )}
    </section>
  )
}
