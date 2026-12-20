'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Gift, Star } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { untyped } from '@/lib/checkin/db'
import { useToast } from '@/components/ui/toast'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { fmt, requestLabel, shortDate, type Reward, type RewardRequest } from '@/lib/points'

export function FamilyRewards({
  playerId,
  name,
  balance,
  rewards,
  requests,
}: {
  playerId: string
  name: string
  balance: number
  rewards: Reward[]
  requests: RewardRequest[]
}) {
  const db = useMemo(() => untyped(createClient()), [])
  const router = useRouter()
  const toast = useToast()
  const [asking, setAsking] = useState<Reward | null>(null)
  const [cancelling, setCancelling] = useState<RewardRequest | null>(null)
  const [busy, setBusy] = useState(false)

  async function ask() {
    if (!asking) return
    setBusy(true)
    const { error } = await db.rpc('request_reward', { p_reward_id: asking.id, p_player_id: playerId })
    setBusy(false)
    setAsking(null)
    if (error) {
      const m = error.message
      return toast.error(/not enough/.test(m) ? 'Not enough points yet.' : /none left/.test(m) ? 'Sorry, none left.' : "Couldn't ask for it. Try again.")
    }
    toast.success('Asked! Staff will let you know when to collect it.')
    router.refresh()
  }

  async function cancel() {
    if (!cancelling) return
    setBusy(true)
    const { error } = await db.rpc('update_reward_request', { p_request_id: cancelling.id, p_status: 'cancelled' })
    setBusy(false)
    setCancelling(null)
    if (error) return toast.error("Couldn't cancel. Staff may already have approved it.")
    toast.success('Cancelled. Points are back.')
    router.refresh()
  }

  const open = requests.filter((r) => r.status === 'requested' || r.status === 'approved')
  const past = requests.filter((r) => !(r.status === 'requested' || r.status === 'approved'))

  return (
    <div className="space-y-4">
      <p className="flex items-center gap-2 rounded-card bg-fp-ink px-4 py-3 text-white">
        <Star className="h-6 w-6 fill-[#FFC93C] text-[#FFC93C]" />
        <span className="font-display text-3xl">{fmt(balance)}</span>
        <span className="text-sm text-white/70">{name} can spend</span>
      </p>

      {open.length > 0 && (
        <section className="space-y-2">
          <h2 className="px-1 text-xs font-semibold uppercase tracking-wide text-fp-ink-3">Asked for</h2>
          <ul className="rounded-card bg-card">
            {open.map((r) => (
              <li key={r.id} className="flex min-h-[60px] items-center gap-3 border-b border-[#EDEDED] px-4 py-2 last:border-b-0">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-bold text-fp-ink">{r.reward_title}</span>
                  <span className={`block text-[13px] font-semibold ${r.status === 'approved' ? 'text-status-present' : 'text-fp-ink-2'}`}>
                    {requestLabel[r.status]} · {fmt(r.cost)} points
                  </span>
                </span>
                {r.status === 'requested' && (
                  <button type="button" onClick={() => setCancelling(r)} className="h-10 shrink-0 rounded-xl px-3 text-sm font-semibold text-fp-ink-2">
                    Cancel
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="space-y-2">
        <h2 className="px-1 text-xs font-semibold uppercase tracking-wide text-fp-ink-3">Rewards</h2>
        {rewards.length === 0 && <p className="rounded-card bg-card px-4 py-4 text-sm text-fp-ink-2">No rewards yet. Keep earning points!</p>}
        {rewards.map((r) => {
          const soldOut = r.stock !== null && r.stock < 1
          const short = r.cost - balance
          return (
            <article key={r.id} className="space-y-2 rounded-card bg-card p-4">
              <div className="flex items-start gap-3">
                <Gift className="mt-0.5 h-6 w-6 shrink-0 text-primary" />
                <div className="min-w-0 flex-1">
                  <p className="text-[17px] font-bold text-fp-ink">{r.title}</p>
                  {r.description && <p className="text-[14px] text-fp-ink-2">{r.description}</p>}
                  {r.sponsor && <p className="text-[13px] text-fp-ink-3">Thanks to {r.sponsor}</p>}
                </div>
                <span className="shrink-0 font-display text-2xl text-fp-ink">{fmt(r.cost)}</span>
              </div>
              {soldOut ? (
                <p className="text-sm font-semibold text-fp-ink-3">None left right now</p>
              ) : short > 0 ? (
                <div className="space-y-1">
                  <div className="h-2 overflow-hidden rounded-full bg-[#EDEDEB]">
                    <div className="h-full rounded-full bg-primary" style={{ width: `${Math.max(0, Math.min(100, (balance / r.cost) * 100))}%` }} />
                  </div>
                  <p className="text-[13px] text-fp-ink-2">{fmt(short)} more points to go</p>
                </div>
              ) : (
                <button type="button" onClick={() => setAsking(r)} className="h-11 w-full rounded-xl bg-primary text-[15px] font-bold text-white">
                  Get this for {fmt(r.cost)} points
                </button>
              )}
            </article>
          )
        })}
      </section>

      {past.length > 0 && (
        <section className="space-y-2">
          <h2 className="px-1 text-xs font-semibold uppercase tracking-wide text-fp-ink-3">Before</h2>
          <ul className="rounded-card bg-card">
            {past.map((r) => (
              <li key={r.id} className="border-b border-[#EDEDED] px-4 py-3 last:border-b-0">
                <p className="text-[15px] font-semibold text-fp-ink">{r.reward_title}</p>
                <p className="text-[13px] text-fp-ink-2">
                  {requestLabel[r.status]} · {shortDate(r.created_at.slice(0, 10))}
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}

      <ConfirmDialog
        open={!!asking}
        onOpenChange={(o) => !o && setAsking(null)}
        title={asking ? `Get ${asking.title}?` : ''}
        description={asking ? `${fmt(asking.cost)} points come off ${name}'s balance. Staff will say when it's ready to collect.` : ''}
        confirmLabel="Yes, get it"
        loading={busy}
        onConfirm={ask}
      />
      <ConfirmDialog
        open={!!cancelling}
        onOpenChange={(o) => !o && setCancelling(null)}
        title="Cancel this?"
        description="The points go back to the balance."
        confirmLabel="Cancel it"
        cancelLabel="Keep it"
        loading={busy}
        onConfirm={cancel}
      />
    </div>
  )
}
