import { NextResponse } from 'next/server'
import webpush from 'web-push'
import { createAdminClient } from '@/lib/supabase/admin'

// Sends waiting reminders (044). The database calls this whenever it queues something, and the hourly
// reminder job calls it again to retry. It only ever sends what is already in the outbox, so being
// called by anyone, or twice, does no harm.
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 30

type Row = {
  outbox_id: number
  title: string
  body: string
  url: string
  tag: string
  endpoint: string
  p256dh: string
  auth: string
}

async function send() {
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY
  const privateKey = process.env.VAPID_PRIVATE_KEY
  const subject = process.env.VAPID_SUBJECT || 'mailto:sgfootballplus@gmail.com'
  if (!publicKey || !privateKey || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return NextResponse.json({ error: 'Push keys are not set up' }, { status: 503 })
  }
  webpush.setVapidDetails(subject, publicKey, privateKey)
  const db = createAdminClient()

  let total = 0
  for (let round = 0; round < 3; round++) {
    const { data, error } = await db.rpc('claim_push_batch', { p_limit: 100 })
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    const rows = (data ?? []) as Row[]
    if (rows.length === 0) break

    const reached = new Set<number>()
    const tried = new Set<number>()
    const gone: string[] = []
    let lastError: string | null = null

    await Promise.all(
      rows.map(async (r) => {
        tried.add(r.outbox_id)
        try {
          await webpush.sendNotification(
            { endpoint: r.endpoint, keys: { p256dh: r.p256dh, auth: r.auth } },
            JSON.stringify({ title: r.title, body: r.body, url: r.url, tag: `${r.tag}-${r.outbox_id}` }),
            { TTL: 60 * 60 * 6, urgency: 'normal' },
          )
          reached.add(r.outbox_id)
        } catch (e: unknown) {
          const status = (e as { statusCode?: number }).statusCode
          if (status === 404 || status === 410) {
            gone.push(r.endpoint)
            reached.add(r.outbox_id) // nothing left to retry for this phone
          } else {
            lastError = `${status ?? ''} ${(e as Error).message ?? 'send failed'}`.trim()
          }
        }
      }),
    )

    const failed = Array.from(tried).filter((id) => !reached.has(id))
    await db.rpc('finish_push_batch', {
      p_sent: Array.from(reached),
      p_failed: failed,
      p_gone: gone,
      p_error: lastError,
    })
    total += reached.size
    if (rows.length < 100) break
  }
  return NextResponse.json({ sent: total })
}

export async function POST() {
  return send()
}

export async function GET() {
  return send()
}
