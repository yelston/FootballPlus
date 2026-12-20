'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { ChevronRight, Gift, Star, X } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { untyped } from '@/lib/checkin/db'
import { useToast } from '@/components/ui/toast'
import { fmt, shortDate, type PlayerPoints } from '@/lib/points'

/** Big total, then recent awards. Staff who gave points by hand (or admins) can take them back. */
export function PointsHistory({ data, name, rewardsHref }: { data: PlayerPoints; name: string; rewardsHref?: string }) {
  const db = useMemo(() => untyped(createClient()), [])
  const router = useRouter()
  const toast = useToast()
  const [busy, setBusy] = useState<string | null>(null)

  async function remove(id: string) {
    setBusy(id)
    const { error } = await db.rpc('remove_points', { p_award_id: id })
    setBusy(null)
    if (error) return toast.error("Couldn't take those back.")
    toast.success('Points taken back')
    router.refresh()
  }

  return (
    <div className="space-y-3">
      <section className="rounded-[24px] bg-fp-ink p-5 text-white">
        <p className="text-[13px] font-semibold text-white/70">{name}&apos;s superhero points</p>
        <p className="flex items-center gap-2 font-display text-6xl leading-none">
          <Star className="h-10 w-10 fill-[#FFC93C] text-[#FFC93C]" /> {fmt(data.total)}
        </p>
        {data.balance !== undefined && (data.spent || 0) > 0 && (
          <p className="mt-2 text-[15px] font-semibold text-white">
            {fmt(data.balance)} left to spend · {fmt(data.spent || 0)} spent on rewards
          </p>
        )}
        {data.earlier > 0 && (
          <p className="mt-2 text-[13px] text-white/70">
            {fmt(data.earlier)} earlier points from before the app, plus {fmt(data.earned)} earned in the app
          </p>
        )}
      </section>
      {rewardsHref && (
        <Link href={rewardsHref} className="flex min-h-[56px] items-center gap-3 rounded-card bg-card px-4 py-3">
          <Gift className="h-5 w-5 text-primary" />
          <span className="flex-1 text-[15px] font-bold text-fp-ink">Rewards</span>
          <span className="text-sm text-fp-ink-2">Spend points</span>
          <ChevronRight className="h-4 w-4 text-fp-ink-3" />
        </Link>
      )}
      <section className="rounded-card bg-card">
        <h2 className="px-4 pt-4 text-xs font-bold uppercase tracking-wide text-fp-ink-3">Latest</h2>
        {data.recent.length === 0 ? (
          <p className="px-4 pb-4 pt-2 text-sm text-fp-ink-2">No points in the app yet. Check in at a session to start.</p>
        ) : (
          <ul>
            {data.recent.map((a) => (
              <li key={a.id} className="flex min-h-[56px] items-center gap-3 border-b border-[#EDEDED] px-4 py-2 last:border-b-0">
                <span className="w-14 shrink-0 font-display text-2xl text-fp-ink">+{a.points}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-semibold text-fp-ink">{a.label}</span>
                  <span className="block truncate text-[13px] text-fp-ink-2">
                    {shortDate(a.awarded_on)}
                    {a.note && ` · ${a.note}`}
                  </span>
                </span>
                {a.can_remove && (
                  <button
                    type="button"
                    aria-label={`Take back ${a.label}`}
                    disabled={busy === a.id}
                    onClick={() => remove(a.id)}
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-fp-ink-3 hover:bg-[#F4F4F2] disabled:opacity-40"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
