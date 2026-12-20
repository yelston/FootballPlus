'use client'

import { useState } from 'react'
import { Copy } from 'lucide-react'
import { useToast } from '@/components/ui/toast'

function b64urlToBytes(s: string): Uint8Array {
  const raw = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4))
  return Uint8Array.from(raw, (c) => c.charCodeAt(0))
}
function bytesToB64url(b: Uint8Array): string {
  return btoa(String.fromCharCode(...Array.from(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

/**
 * Admin, one time: makes the web push key pair (VAPID, P-256) right here in the browser, so the private
 * key is never sent anywhere. The admin copies both into Vercel's environment variables.
 */
export function PushKeyMaker() {
  const toast = useToast()
  const [keys, setKeys] = useState<{ publicKey: string; privateKey: string } | null>(null)

  async function make() {
    const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])
    const jwk = await crypto.subtle.exportKey('jwk', pair.privateKey)
    const x = b64urlToBytes(jwk.x!)
    const y = b64urlToBytes(jwk.y!)
    const pub = new Uint8Array(65)
    pub[0] = 4
    pub.set(x, 1)
    pub.set(y, 33)
    setKeys({ publicKey: bytesToB64url(pub), privateKey: jwk.d! })
  }

  async function copy(text: string) {
    await navigator.clipboard.writeText(text)
    toast.success('Copied.')
  }

  const rows = keys
    ? [
        { name: 'NEXT_PUBLIC_VAPID_PUBLIC_KEY', value: keys.publicKey },
        { name: 'VAPID_PRIVATE_KEY', value: keys.privateKey },
        { name: 'VAPID_SUBJECT', value: 'mailto:sgfootballplus@gmail.com' },
      ]
    : []

  return (
    <div className="space-y-3 rounded-card bg-card p-4">
      <p className="text-[15px] font-semibold text-fp-ink">Set up push keys (once)</p>
      <p className="text-sm text-fp-ink-2">
        Reminders need a key pair in Vercel. Make it here (it stays in this browser), then add the three values in Vercel, Settings,
        Environment Variables, for Production and Preview, and redeploy. Use the same keys for dev and main.
      </p>
      {!keys ? (
        <button type="button" onClick={make} className="flex h-11 w-full items-center justify-center rounded-full bg-fp-ink text-sm font-semibold text-white">
          Make push keys
        </button>
      ) : (
        <ul className="space-y-2">
          {rows.map((r) => (
            <li key={r.name} className="rounded-xl border border-fp-line p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-fp-ink-3">{r.name}</span>
                <button type="button" onClick={() => copy(r.value)} className="flex items-center gap-1 text-sm font-semibold text-primary">
                  <Copy className="h-4 w-4" /> Copy
                </button>
              </div>
              <p className="mt-1 break-all font-mono text-xs text-fp-ink">{r.value}</p>
            </li>
          ))}
          <li className="text-sm text-fp-ink-3">Leaving this page forgets the keys, so copy all three first.</li>
        </ul>
      )}
    </div>
  )
}
