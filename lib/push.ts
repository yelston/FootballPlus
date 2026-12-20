// Web push helpers for the browser (044). iPhones only allow push for apps added to the Home Screen
// (iOS 16.4 or later); Android Chrome allows it in the browser too.

export const VAPID_PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || ''

export type PushPrefs = {
  training: boolean
  matches: boolean
  updates: boolean
  this_device: boolean
  devices: number
}

export type PushSupport =
  | 'ok'
  | 'ios-install' // iPhone/iPad in the browser: add to Home Screen first
  | 'unsupported' // old browser
  | 'not-set-up' // the app has no VAPID key yet

export function isIos(): boolean {
  if (typeof navigator === 'undefined') return false
  return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
}

export function isStandalone(): boolean {
  if (typeof window === 'undefined') return false
  return window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true
}

export function pushSupport(): PushSupport {
  if (!VAPID_PUBLIC_KEY) return 'not-set-up'
  const has = typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
  if (has) return 'ok'
  if (isIos() && !isStandalone()) return 'ios-install'
  return 'unsupported'
}

function keyBytes(base64: string): Uint8Array {
  const padded = (base64 + '='.repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/')
  const raw = atob(padded)
  const out = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i)
  return out
}

export async function registration(): Promise<ServiceWorkerRegistration> {
  const existing = await navigator.serviceWorker.getRegistration('/')
  if (existing) return existing
  await navigator.serviceWorker.register('/sw.js', { scope: '/' })
  return navigator.serviceWorker.ready
}

/** This phone's current push subscription, if reminders are on. */
export async function currentSubscription(): Promise<PushSubscription | null> {
  if (pushSupport() !== 'ok') return null
  const reg = await navigator.serviceWorker.getRegistration('/')
  return reg ? reg.pushManager.getSubscription() : null
}

/** Asks permission (must run from a tap) and subscribes. Returns null if the person said no. */
export async function subscribe(): Promise<PushSubscription | null> {
  const permission = await Notification.requestPermission()
  if (permission !== 'granted') return null
  const reg = await registration()
  const existing = await reg.pushManager.getSubscription()
  if (existing) return existing
  return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(VAPID_PUBLIC_KEY) as BufferSource })
}

export function subscriptionParts(sub: PushSubscription) {
  const json = sub.toJSON()
  return {
    p_endpoint: sub.endpoint,
    p_p256dh: json.keys?.p256dh || '',
    p_auth: json.keys?.auth || '',
    p_user_agent: navigator.userAgent.slice(0, 300),
  }
}

/** On sign out: stop this phone getting reminders for the login that is leaving. Never throws. */
export async function forgetThisPhone(rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<unknown>) {
  try {
    const sub = await currentSubscription()
    if (!sub) return
    await rpc('remove_push_subscription', { p_endpoint: sub.endpoint })
    await sub.unsubscribe()
  } catch {
    // ignore: signing out matters more
  }
}
