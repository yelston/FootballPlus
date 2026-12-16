'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { untyped } from '@/lib/checkin/db'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

// Draft wording until NT approves the final consent text (plan: open item).
export const CONSENT_VERSION = 'draft-2026-12'

export function JoinTeamForm({ initialCode }: { initialCode: string }) {
  const router = useRouter()
  const [code, setCode] = useState(initialCode.toUpperCase())
  const [first, setFirst] = useState('')
  const [last, setLast] = useState('')
  const [dob, setDob] = useState('')
  const [relationship, setRelationship] = useState<'parent' | 'guardian'>('parent')
  const [consent, setConsent] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    if (!consent) return setError('Please tick the consent box to continue.')
    setLoading(true)
    const supabase = createClient()
    const {
      data: { user },
    } = await supabase.auth.getUser()
    const { data, error } = await untyped(supabase).rpc('join_team', {
      p_code: code.trim(),
      p_first_name: first,
      p_last_name: last,
      p_dob: dob,
      p_relationship: relationship,
      p_consent_version: CONSENT_VERSION,
      p_display_name: (user?.user_metadata?.display_name as string) || (user?.user_metadata?.full_name as string) || null,
    })
    setLoading(false)
    if (error) {
      if (error.message.includes('team code')) return setError("We couldn't find that team code. Check it with your coach.")
      if (error.message.includes('date of birth')) return setError('Check the date of birth.')
      if (error.message.includes('too many')) return setError('This login already has the most children allowed.')
      return setError("That didn't save. Try again.")
    }
    const row = Array.isArray(data) ? data[0] : data
    setDone(row?.team_name || 'the team')
  }

  if (done) {
    return (
      <div className="space-y-4 rounded-card bg-card p-5">
        <p className="font-display text-2xl text-fp-ink">Sent to {done}</p>
        <p className="text-[15px] text-fp-ink-2">
          {first} will show up once the coach confirms. That&apos;s usually at the next session.
        </p>
        <Button
          size="lg"
          className="w-full"
          onClick={() => {
            router.push('/family')
            router.refresh()
          }}
        >
          Done
        </Button>
      </div>
    )
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      {error && (
        <p className="rounded-xl bg-status-absent-bg px-3 py-2 text-sm font-semibold text-status-absent">{error}</p>
      )}
      <div className="space-y-1.5">
        <Label htmlFor="code">Team code</Label>
        <Input
          id="code"
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))}
          autoCapitalize="characters"
          autoComplete="off"
          placeholder="e.g. K7M2QX"
          className="h-14 text-center font-display text-3xl tracking-[0.3em]"
          required
        />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label htmlFor="first">Child&apos;s first name</Label>
          <Input id="first" value={first} onChange={(e) => setFirst(e.target.value)} required />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="last">Last name</Label>
          <Input id="last" value={last} onChange={(e) => setLast(e.target.value)} required />
        </div>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="dob">Date of birth</Label>
        <Input id="dob" type="date" value={dob} onChange={(e) => setDob(e.target.value)} required />
      </div>
      <fieldset className="space-y-1.5">
        <legend className="text-sm font-medium">You are their</legend>
        <div className="grid grid-cols-2 gap-2">
          {(['parent', 'guardian'] as const).map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setRelationship(r)}
              aria-pressed={relationship === r}
              className={
                'h-11 rounded-xl border text-sm font-semibold ' +
                (relationship === r ? 'border-fp-ink bg-fp-ink text-white' : 'border-fp-line bg-card text-fp-ink')
              }
            >
              {r === 'parent' ? 'Parent' : 'Guardian'}
            </button>
          ))}
        </div>
      </fieldset>
      <label className="flex items-start gap-3 rounded-card bg-card p-4 text-sm text-fp-ink-2">
        <input
          type="checkbox"
          checked={consent}
          onChange={(e) => setConsent(e.target.checked)}
          className="mt-0.5 h-5 w-5 shrink-0 accent-[#C8231D]"
        />
        <span>
          I&apos;m this child&apos;s parent or guardian. I agree to Football Plus keeping their attendance and progress
          records, and to them checking in with this app.
        </span>
      </label>
      <Button type="submit" size="lg" className="w-full" disabled={loading}>
        {loading ? 'Sending…' : 'Send to coach'}
      </Button>
    </form>
  )
}
