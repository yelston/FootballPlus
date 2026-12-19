'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2, Lock, Star } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { untyped } from '@/lib/checkin/db'
import { useToast } from '@/components/ui/toast'

export interface ChampionRecord {
  active: boolean
  mentorId: string | null
  mentorName: string | null
  startDate: string | null
  endedOn: string | null
}

function niceDate(d: string) {
  return new Intl.DateTimeFormat('en-SG', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(`${d}T00:00:00Z`)
  )
}

/**
 * Champions programme (029). Hidden from coaches, parents and other players: the page
 * only renders this for admins (who can change it) and the child's own mentor (read only).
 */
export function ChampionsPanel({
  playerId,
  record,
  canEdit,
  staff,
}: {
  playerId: string
  record: ChampionRecord | null
  canEdit: boolean
  staff: { id: string; name: string }[]
}) {
  const db = useMemo(() => untyped(createClient()), [])
  const router = useRouter()
  const toast = useToast()
  const [active, setActive] = useState(record?.active ?? false)
  const [mentorId, setMentorId] = useState(record?.mentorId ?? '')
  const [startDate, setStartDate] = useState(record?.startDate ?? '')
  const [busy, setBusy] = useState(false)

  const changed =
    active !== (record?.active ?? false) ||
    mentorId !== (record?.mentorId ?? '') ||
    startDate !== (record?.startDate ?? '')

  async function save() {
    setBusy(true)
    const { error } = await db.rpc('set_champion', {
      p_player_id: playerId,
      p_active: active,
      p_mentor_id: mentorId || null,
      p_start_date: startDate || null,
    })
    setBusy(false)
    if (error) return toast.error("Couldn't save. Try again.")
    toast.success(active ? 'Champions details saved' : 'No longer a Champion')
    router.refresh()
  }

  return (
    <section aria-label="Champions programme" className="mt-4 rounded-[18px] border border-[#EDEDED] bg-card p-4">
      <div className="flex items-center gap-2">
        <Star className="h-4 w-4 text-fp-ink" />
        <h2 className="flex-1 text-base font-bold text-fp-ink">Champions</h2>
        <span className="flex items-center gap-1 text-xs text-fp-ink-3">
          <Lock className="h-3.5 w-3.5" /> Private
        </span>
      </div>

      {!canEdit ? (
        <dl className="mt-3 space-y-1 text-sm">
          <div className="flex justify-between gap-3">
            <dt className="text-fp-ink-3">Status</dt>
            <dd className="font-medium">{record?.active ? 'Champion' : `Ended${record?.endedOn ? ` ${niceDate(record.endedOn)}` : ''}`}</dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="text-fp-ink-3">Mentor</dt>
            <dd className="font-medium">{record?.mentorName || 'Not set'}</dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="text-fp-ink-3">Started</dt>
            <dd className="font-medium">{record?.startDate ? niceDate(record.startDate) : 'Not set'}</dd>
          </div>
        </dl>
      ) : (
        <div className="mt-3 space-y-3">
          <label className="flex min-h-[44px] cursor-pointer items-center justify-between gap-3">
            <span className="text-sm font-semibold text-fp-ink">This child is a Champion</span>
            <input
              type="checkbox"
              checked={active}
              onChange={(e) => setActive(e.target.checked)}
              className="h-5 w-5 accent-[#E4312B]"
            />
          </label>
          {record && !record.active && record.endedOn && !active && (
            <p className="text-xs text-fp-ink-3">Was a Champion until {niceDate(record.endedOn)}.</p>
          )}
          {active && (
            <>
              <div className="space-y-1">
                <label htmlFor="champ-mentor" className="block text-[13px] font-semibold text-fp-ink-2">
                  Mentor
                </label>
                <select
                  id="champ-mentor"
                  value={mentorId}
                  onChange={(e) => setMentorId(e.target.value)}
                  className="h-11 w-full rounded-xl border border-[#DADADA] bg-white px-3 text-base text-fp-ink"
                >
                  <option value="">Not set yet</option>
                  {staff.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
                <p className="text-xs text-fp-ink-3">Gets the follow-up when this child misses 2 sessions in a row.</p>
              </div>
              <div className="space-y-1">
                <label htmlFor="champ-start" className="block text-[13px] font-semibold text-fp-ink-2">
                  Start date
                </label>
                <input
                  id="champ-start"
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="h-11 w-full rounded-xl border border-[#DADADA] bg-white px-3 text-base text-fp-ink"
                />
                <p className="text-xs text-fp-ink-3">Used for the before and after surveys and the grant report.</p>
              </div>
            </>
          )}
          {changed && (
            <button
              type="button"
              onClick={save}
              disabled={busy}
              className="flex h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-primary text-sm font-bold text-white hover:bg-fp-red-dark disabled:opacity-60"
            >
              {busy && <Loader2 className="h-4 w-4 animate-spin" />} Save
            </button>
          )}
        </div>
      )}
    </section>
  )
}
