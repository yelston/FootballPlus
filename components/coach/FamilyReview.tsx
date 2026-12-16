'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Copy, RefreshCw } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { untyped } from '@/lib/checkin/db'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { useToast } from '@/components/ui/toast'

export interface TeamCode {
  id: string
  name: string
  join_code: string | null
}

export interface PendingLink {
  id: string
  team_id: string
  team_name: string
  child_first_name: string
  child_last_name: string
  child_dob: string
  relationship: string
  created_at: string
  candidates: { id: string; firstName: string; lastName: string; preferredName: string | null; dob: string }[]
}

function formatDob(d: string) {
  return new Date(`${d}T00:00:00`).toLocaleDateString('en-SG', { day: 'numeric', month: 'short', year: 'numeric' })
}

export function FamilyReview({ teams, pending }: { teams: TeamCode[]; pending: PendingLink[] }) {
  const router = useRouter()
  const toast = useToast()
  const db = untyped(createClient())
  const [busy, setBusy] = useState<string | null>(null)
  const [codes, setCodes] = useState<Record<string, string | null>>(
    Object.fromEntries(teams.map((t) => [t.id, t.join_code]))
  )
  const [resetTeam, setResetTeam] = useState<TeamCode | null>(null)

  async function review(link: PendingLink, action: 'confirm' | 'reject', playerId: string | null) {
    setBusy(link.id)
    const { error } = await db.rpc('review_family_link', {
      p_link_id: link.id,
      p_action: action,
      p_player_id: playerId,
    })
    setBusy(null)
    if (error) return toast.error("That didn't save. Try again.")
    toast.success(action === 'confirm' ? `${link.child_first_name} can now check in.` : 'Request turned down.')
    router.refresh()
  }

  async function newCode(team: TeamCode) {
    const { data, error } = await db.rpc('new_join_code', { p_team_id: team.id })
    setResetTeam(null)
    if (error) return toast.error("Couldn't change the code. Try again.")
    setCodes((c) => ({ ...c, [team.id]: data as string }))
    toast.success(`${team.name} has a new code. The old one stops working.`)
  }

  return (
    <div className="space-y-6">
      <section>
        <h2 className="mb-2 px-1 text-xs font-semibold uppercase tracking-wide text-fp-ink-3">Team codes</h2>
        <ul className="divide-y divide-fp-line overflow-hidden rounded-card bg-card">
          {teams.map((t) => (
            <li key={t.id} className="flex min-h-[64px] items-center justify-between gap-3 px-4 py-2">
              <div className="min-w-0">
                <p className="truncate text-[15px] font-semibold text-fp-ink">{t.name}</p>
                <p className="font-display text-2xl tracking-[0.2em] text-fp-ink">{codes[t.id] || '—'}</p>
              </div>
              <div className="flex shrink-0 gap-1">
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Copy ${t.name} join link`}
                  onClick={async () => {
                    const link = `${window.location.origin}/signup?code=${codes[t.id]}`
                    await navigator.clipboard.writeText(
                      `Join ${t.name} on the Football Plus app: ${link} (team code ${codes[t.id]})`
                    )
                    toast.success('Copied. Paste it into your team chat.')
                  }}
                >
                  <Copy className="h-5 w-5" />
                </Button>
                <Button variant="ghost" size="icon" aria-label={`New code for ${t.name}`} onClick={() => setResetTeam(t)}>
                  <RefreshCw className="h-5 w-5" />
                </Button>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h2 className="mb-2 px-1 text-xs font-semibold uppercase tracking-wide text-fp-ink-3">
          Waiting for you ({pending.length})
        </h2>
        {pending.length === 0 ? (
          <p className="rounded-card bg-card p-4 text-[15px] text-fp-ink-2">No one is waiting.</p>
        ) : (
          <ul className="space-y-3">
            {pending.map((l) => (
              <li key={l.id} className="space-y-3 rounded-card bg-card p-4">
                <div>
                  <p className="text-lg font-bold text-fp-ink">
                    {l.child_first_name} {l.child_last_name}
                  </p>
                  <p className="text-sm text-fp-ink-2">
                    Born {formatDob(l.child_dob)} · {l.team_name} · added by their {l.relationship}
                  </p>
                </div>
                {l.candidates.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-xs font-semibold uppercase tracking-wide text-fp-ink-3">Already in our records?</p>
                    {l.candidates.map((c) => (
                      <Button
                        key={c.id}
                        variant="outline"
                        className="h-auto min-h-11 w-full justify-between py-2 text-left"
                        disabled={busy === l.id}
                        onClick={() => review(l, 'confirm', c.id)}
                      >
                        <span>
                          {c.preferredName || c.firstName} {c.lastName}
                          <span className="block text-xs font-normal text-fp-ink-3">Born {formatDob(c.dob)}</span>
                        </span>
                        <span className="text-sm font-semibold text-fp-red-dark">This is them</span>
                      </Button>
                    ))}
                  </div>
                )}
                <div className="flex gap-2">
                  <Button className="flex-1" disabled={busy === l.id} onClick={() => review(l, 'confirm', null)}>
                    {l.candidates.length > 0 ? 'Add as new player' : 'Confirm, add player'}
                  </Button>
                  <Button variant="ghost" disabled={busy === l.id} onClick={() => review(l, 'reject', null)}>
                    Not ours
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <ConfirmDialog
        open={!!resetTeam}
        onOpenChange={(o) => !o && setResetTeam(null)}
        title={`New code for ${resetTeam?.name ?? ''}?`}
        description="The old code stops working straight away. Families already linked are not affected."
        confirmLabel="Change code"
        onConfirm={async () => {
          if (resetTeam) await newCode(resetTeam)
        }}
      />
    </div>
  )
}
