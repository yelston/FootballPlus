'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Bell, BellOff, Loader2, Share, PlusSquare } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { untyped } from '@/lib/checkin/db'
import { useToast } from '@/components/ui/toast'
import { Switch } from '@/components/ui/switch'
import {
  currentSubscription,
  isIos,
  pushSupport,
  subscribe,
  subscriptionParts,
  type PushPrefs,
  type PushSupport,
} from '@/lib/push'

type Kind = 'training' | 'matches' | 'updates'

const FAMILY_KINDS: { key: Kind; label: string; hint: string }[] = [
  { key: 'training', label: 'Training', hint: 'A few hours before, and if it is cancelled' },
  { key: 'matches', label: 'Matches', hint: 'The evening before' },
  { key: 'updates', label: 'Rewards, challenges and surveys', hint: 'When the coach approves or checks something' },
]
const STAFF_KINDS: { key: Kind; label: string; hint: string }[] = [
  { key: 'updates', label: 'Follow-ups', hint: 'A player missed 2 sessions or is feeling low' },
]

export function RemindersSettings({ audience }: { audience: 'family' | 'staff' }) {
  const db = useMemo(() => untyped(createClient()), [])
  const toast = useToast()
  const [support, setSupport] = useState<PushSupport | null>(null)
  const [permission, setPermission] = useState<NotificationPermission | null>(null)
  const [sub, setSub] = useState<PushSubscription | null>(null)
  const [prefs, setPrefs] = useState<PushPrefs | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const kinds = audience === 'family' ? FAMILY_KINDS : STAFF_KINDS

  const load = useCallback(async () => {
    const s = pushSupport()
    setSupport(s)
    if (s !== 'ok') return
    setPermission(Notification.permission)
    const current = await currentSubscription().catch(() => null)
    // A phone that's on but saved under another login (or lost) gets saved again.
    if (current) await db.rpc('save_push_subscription', subscriptionParts(current))
    setSub(current)
    const { data } = await db.rpc('my_push_prefs', { p_endpoint: current?.endpoint ?? null })
    setPrefs(((data || []) as PushPrefs[])[0] ?? null)
  }, [db])

  useEffect(() => {
    load()
  }, [load])

  async function turnOn() {
    setBusy('on')
    try {
      const s = await subscribe()
      setPermission(Notification.permission)
      if (!s) {
        toast.error('Reminders are blocked. Allow notifications for Football Plus in your phone settings.')
        return
      }
      const { error } = await db.rpc('save_push_subscription', subscriptionParts(s))
      if (error) throw error
      toast.success('Reminders are on for this phone.')
      await load()
    } catch {
      toast.error("Couldn't turn reminders on. Try again.")
    } finally {
      setBusy(null)
    }
  }

  async function turnOff() {
    if (!sub) return
    setBusy('off')
    await db.rpc('remove_push_subscription', { p_endpoint: sub.endpoint })
    await sub.unsubscribe().catch(() => undefined)
    setBusy(null)
    toast.success('Reminders are off for this phone.')
    await load()
  }

  async function setKind(key: Kind, value: boolean) {
    if (!prefs) return
    const next = { ...prefs, [key]: value }
    setPrefs(next)
    const { error } = await db.rpc('set_push_prefs', { p_training: next.training, p_matches: next.matches, p_updates: next.updates })
    if (error) {
      setPrefs(prefs)
      toast.error("Couldn't save. Try again.")
    }
  }

  async function test() {
    setBusy('test')
    const { data, error } = await db.rpc('send_test_push')
    setBusy(null)
    if (error || data === false) return toast.error("Couldn't send a test. Try again.")
    toast.success('Sent. It should arrive in a few seconds.')
  }

  if (support === null) {
    return (
      <div className="flex items-center gap-2 rounded-card bg-card px-4 py-4 text-sm text-fp-ink-2">
        <Loader2 className="h-4 w-4 animate-spin" /> Checking this phone…
      </div>
    )
  }

  if (support === 'not-set-up') {
    return <p className="rounded-card bg-card px-4 py-4 text-sm text-fp-ink-2">Reminders aren&apos;t switched on for Football Plus yet. Check back soon.</p>
  }

  if (support === 'ios-install') {
    return (
      <div className="space-y-3 rounded-card bg-card p-4">
        <p className="text-[15px] font-semibold text-fp-ink">On iPhone, add Football Plus to your Home Screen first</p>
        <ol className="space-y-3 text-[15px] text-fp-ink-2">
          <li className="flex items-start gap-3">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-fp-page font-semibold text-fp-ink">1</span>
            <span>
              In Safari, tap <Share className="inline h-4 w-4 align-text-bottom" /> <b>Share</b> at the bottom of the screen.
            </span>
          </li>
          <li className="flex items-start gap-3">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-fp-page font-semibold text-fp-ink">2</span>
            <span>
              Tap <PlusSquare className="inline h-4 w-4 align-text-bottom" /> <b>Add to Home Screen</b>, then <b>Add</b>.
            </span>
          </li>
          <li className="flex items-start gap-3">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-fp-page font-semibold text-fp-ink">3</span>
            <span>Open Football Plus from your Home Screen, sign in, and come back to this page.</span>
          </li>
        </ol>
        <p className="text-sm text-fp-ink-3">Needs iOS 16.4 or newer.</p>
      </div>
    )
  }

  if (support === 'unsupported') {
    return (
      <p className="rounded-card bg-card px-4 py-4 text-sm text-fp-ink-2">
        This browser can&apos;t show reminders. {isIos() ? 'Update your iPhone, then add Football Plus to your Home Screen.' : 'Try Chrome on Android.'}
      </p>
    )
  }

  const on = !!sub && !!prefs?.this_device

  return (
    <div className="space-y-4">
      <div className="rounded-card bg-card p-4">
        <div className="flex items-center gap-3">
          {on ? <Bell className="h-6 w-6 shrink-0 text-primary" /> : <BellOff className="h-6 w-6 shrink-0 text-fp-ink-3" />}
          <div className="min-w-0 flex-1">
            <p className="text-[15px] font-semibold text-fp-ink">{on ? 'Reminders are on for this phone' : 'Reminders are off for this phone'}</p>
            {prefs && prefs.devices > (on ? 1 : 0) && (
              <p className="text-sm text-fp-ink-2">
                Also on {prefs.devices - (on ? 1 : 0)} other {prefs.devices - (on ? 1 : 0) === 1 ? 'phone' : 'phones'}
              </p>
            )}
          </div>
        </div>
        {permission === 'denied' && !on ? (
          <p className="mt-3 text-sm text-fp-ink-2">
            Notifications are blocked for Football Plus. Allow them in your phone&apos;s settings ({isIos() ? 'Settings, Notifications, Football Plus' : 'tap the lock next to the address, then Notifications'}), then come back here.
          </p>
        ) : on ? (
          <div className="mt-4 flex gap-2">
            <button
              type="button"
              onClick={test}
              disabled={!!busy}
              className="flex h-11 flex-1 items-center justify-center rounded-full bg-fp-page text-sm font-semibold text-fp-ink disabled:opacity-60"
            >
              {busy === 'test' ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Send me a test'}
            </button>
            <button
              type="button"
              onClick={turnOff}
              disabled={!!busy}
              className="flex h-11 flex-1 items-center justify-center rounded-full border border-fp-line text-sm font-semibold text-fp-ink-2 disabled:opacity-60"
            >
              {busy === 'off' ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Turn off'}
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={turnOn}
            disabled={!!busy}
            className="mt-4 flex h-12 w-full items-center justify-center rounded-full bg-fp-red-press text-[15px] font-semibold text-white active:bg-fp-red-dark disabled:opacity-60"
          >
            {busy === 'on' ? <Loader2 className="h-5 w-5 animate-spin" /> : 'Turn on reminders'}
          </button>
        )}
      </div>

      {prefs && prefs.devices > 0 && (
        <section>
          <h2 className="mb-2 px-1 text-xs font-semibold uppercase tracking-wide text-fp-ink-3">Remind me about</h2>
          <ul className="divide-y divide-fp-line overflow-hidden rounded-card bg-card">
            {kinds.map((k) => (
              <li key={k.key} className="flex min-h-[64px] items-center gap-3 px-4 py-3">
                <label htmlFor={`push-${k.key}`} className="min-w-0 flex-1">
                  <span className="block text-[15px] font-semibold text-fp-ink">{k.label}</span>
                  <span className="block text-sm text-fp-ink-2">{k.hint}</span>
                </label>
                <Switch id={`push-${k.key}`} checked={prefs[k.key]} onCheckedChange={(v) => setKind(k.key, v)} />
              </li>
            ))}
          </ul>
          <p className="mt-2 px-1 text-sm text-fp-ink-3">These apply to every phone signed in with this login.</p>
        </section>
      )}
    </div>
  )
}
