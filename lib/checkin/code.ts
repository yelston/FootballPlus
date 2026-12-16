/**
 * Rotating check-in codes.
 *
 * One code for every team and session (022). It changes every interval.
 * code = first 40 bits of HMAC-SHA256(secret, `fp:${step}`), written as
 * 8 characters from an alphabet without look-alikes (no I, O, 0, 1).
 * step = floor(unix seconds / interval). The coach's phone computes this locally,
 * so the QR keeps working without signal; the server repeats the same sum with
 * pgcrypto's hmac() when a player scans and picks the player's session (family step).
 */

export const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

export function currentStep(nowMs: number, intervalSeconds: number): number {
  return Math.floor(nowMs / 1000 / intervalSeconds)
}

/** Milliseconds until the code changes. */
export function msUntilNextStep(nowMs: number, intervalSeconds: number): number {
  const intervalMs = intervalSeconds * 1000
  return intervalMs - (nowMs % intervalMs)
}

function hexToBytes(hex: string): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(new ArrayBuffer(hex.length / 2))
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16)
  return out
}

export function encodeCode(bytes: Uint8Array): string {
  // 5 bytes = 40 bits = 8 characters of 5 bits each
  let bits = 0
  let value = 0
  let out = ''
  for (let i = 0; i < 5; i++) {
    value = (value << 8) | bytes[i]
    bits += 8
    while (bits >= 5) {
      out += CODE_ALPHABET[(value >>> (bits - 5)) & 31]
      bits -= 5
    }
    value &= (1 << bits) - 1
  }
  return out
}

export async function checkinCode(secretHex: string, step: number): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    hexToBytes(secretHex),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  )
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`fp:${step}`))
  return encodeCode(new Uint8Array(sig))
}

/** What the QR holds: a link, so even the phone's own camera opens the app. */
export function checkinUrl(origin: string, code: string): string {
  return `${origin}/c?k=${code}`
}
