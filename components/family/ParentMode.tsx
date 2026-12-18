'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Lock, Plus, KeyRound } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { untyped } from '@/lib/checkin/db'
import type { ParentModeStatus } from '@/lib/family'
import { formatTime } from '@/lib/checkin/time'
import { PinPad } from '@/components/fp'
import { Button } from '@/components/ui/button'

type View = 'enter' | 'menu' | 'set' | 'reset'

function SetPin({ title, onDone, rpcName }: { title: string; onDone: () => void; rpcName: 'set_parent_pin' | 'reset_parent_pin' }) {
  const [length, setLength] = useState<4 | 6>(4)
  const [first, setFirst] = useState<string | null>(null)
  const [error, setError] = useState<string | undefined>()
  const [busy, setBusy] = useState(false)

  async function complete(pin: string) {
    if (!first) {
      setFirst(pin)
      setError(undefined)
      return
    }
    if (pin !== first) {
      setFirst(null)
      setError("Those didn't match. Start again.")
      return
    }
    setBusy(true)
    const { error } = await untyped(createClient()).rpc(rpcName, { p_pin: pin })
    setBusy(false)
    if (error) {
      setFirst(null)
      setError(
        error.message.includes('sign in again')
          ? 'For safety, sign out and sign in again, then set a new PIN.'
          : "That didn't save. Try again."
      )
      return
    }
    onDone()
  }

  return (
    <div className="space-y-6">
      <div className="text-center">
        <h1 className="font-display text-4xl text-fp-ink">{title}</h1>
        <p className="mt-1 text-[15px] text-fp-ink-2">
          {first ? 'Type it once more.' : 'Only parents should know this. You’ll need it to add children or change settings.'}
        </p>
      </div>
      {!first && (
        <div className="mx-auto grid max-w-[300px] grid-cols-2 gap-2 rounded-2xl bg-secondary p-1">
          {([4, 6] as const).map((n) => (
            <button
              key={n}
              type="button"
              aria-pressed={length === n}
              onClick={() => setLength(n)}
              className={
                'h-11 rounded-xl text-sm font-semibold ' + (length === n ? 'bg-card text-fp-ink shadow-sm' : 'text-fp-ink-2')
              }
            >
              {n} digits
            </button>
          ))}
        </div>
      )}
      <PinPad key={`${length}-${first ? 2 : 1}`} length={length} onComplete={complete} error={error} disabled={busy} />
    </div>
  )
}

export function ParentMode({ initial, next, reset }: { initial: ParentModeStatus; next: string | null; reset: boolean }) {
  const router = useRouter()
  const [status, setStatus] = useState(initial)
  const [view, setView] = useState<View>(
    reset ? 'reset' : !initial.has_pin ? 'set' : initial.unlocked ? 'menu' : 'enter'
  )
  const [error, setError] = useState<string | undefined>()
  const [busy, setBusy] = useState(false)
  const db = untyped(createClient())

  function unlocked() {
    setStatus((s) => ({ ...s, has_pin: true, unlocked: true, locked_until: null }))
    if (next) {
      router.push(next)
      router.refresh()
      return
    }
    setView('menu')
  }

  async function verify(pin: string) {
    setBusy(true)
    const { data, error } = await db.rpc('verify_parent_pin', { p_pin: pin })
    setBusy(false)
    const row = (Array.isArray(data) ? data[0] : data) as
      | { result: 'ok' | 'wrong' | 'locked' | 'no_pin'; attempts_left: number | null; locked_until: string | null }
      | undefined
    if (error || !row) return setError("Couldn't check the PIN. Try again.")
    if (row.result === 'ok') return unlocked()
    if (row.result === 'no_pin') return setView('set')
    if (row.result === 'locked') {
      setStatus((s) => ({ ...s, locked_until: row.locked_until }))
      return setError(undefined)
    }
    setError(`Wrong PIN. ${row.attempts_left} ${row.attempts_left === 1 ? 'try' : 'tries'} left.`)
  }

  async function forgot() {
    await createClient().auth.signOut()
    router.push(`/login?next=${encodeURIComponent('/family/parent?reset=1')}`)
  }

  if (view === 'set') return <SetPin title={status.has_pin ? 'New PIN' : 'Set a parent PIN'} rpcName="set_parent_pin" onDone={unlocked} />
  if (view === 'reset') return <SetPin title="Set a new PIN" rpcName="reset_parent_pin" onDone={unlocked} />

  if (view === 'enter') {
    const lockedUntil = status.locked_until && new Date(status.locked_until) > new Date() ? status.locked_until : null
    return (
      <div className="space-y-6">
        <div className="text-center">
          <h1 className="font-display text-4xl text-fp-ink">Parent mode</h1>
          <p className="mt-1 text-[15px] text-fp-ink-2">
            {lockedUntil ? `Too many wrong tries. Try again after ${formatTime(lockedUntil)}.` : 'Enter your parent PIN.'}
          </p>
        </div>
        <PinPad length={status.pin_length || 4} onComplete={verify} error={error} disabled={busy || !!lockedUntil} />
        <div className="text-center">
          <button type="button" onClick={forgot} className="h-11 text-sm font-semibold text-fp-red-dark">
            Forgot PIN? Sign in again to reset it
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-4xl text-fp-ink">Parent mode</h1>
        <p className="mt-1 text-[15px] text-fp-ink-2">Unlocked on this phone for 30 minutes.</p>
      </div>
      <ul className="divide-y divide-fp-line overflow-hidden rounded-card bg-card">
        <li>
          <Link href="/join" className="flex min-h-[56px] items-center gap-3 px-4 text-[15px] font-semibold text-fp-ink">
            <Plus className="h-5 w-5 text-fp-ink-2" /> Add a child or team
          </Link>
        </li>
        <li>
          <button
            type="button"
            onClick={() => setView('set')}
            className="flex min-h-[56px] w-full items-center gap-3 px-4 text-left text-[15px] font-semibold text-fp-ink"
          >
            <KeyRound className="h-5 w-5 text-fp-ink-2" /> Change PIN
          </button>
        </li>
      </ul>
      <Button
        variant="outline"
        size="lg"
        className="w-full gap-2"
        disabled={busy}
        onClick={async () => {
          setBusy(true)
          await db.rpc('lock_parent_mode')
          router.push('/family')
          router.refresh()
        }}
      >
        <Lock className="h-5 w-5" /> Lock and hand back
      </Button>
    </div>
  )
}
