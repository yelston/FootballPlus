'use server'

import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { untyped } from '@/lib/checkin/db'
import { singaporeDateTime, todayInSingapore } from '@/lib/checkin/time'

export async function startSession(formData: FormData) {
  const teamId = String(formData.get('teamId') || '')
  const start = String(formData.get('start') || '')
  const end = String(formData.get('end') || '')
  const type = String(formData.get('type') || 'training')
  const location = String(formData.get('location') || '').trim() || null

  if (!teamId || !/^\d{2}:\d{2}$/.test(start) || !/^\d{2}:\d{2}$/.test(end)) {
    redirect('/coach?error=missing')
  }

  const date = todayInSingapore()
  const startsAt = singaporeDateTime(date, start)
  const endsAt = singaporeDateTime(date, end)
  if (new Date(endsAt) <= new Date(startsAt)) {
    redirect('/coach?error=times')
  }

  // Check-in opens 30 minutes before the start and closes when the session ends
  // (decided 14 Dec 2026).
  const opensAt = new Date(new Date(startsAt).getTime() - 30 * 60_000).toISOString()

  const db = untyped(createClient())
  const { data, error } = await db
    .from('sessions')
    .insert({
      team_id: teamId,
      type,
      location,
      session_date: date,
      starts_at: startsAt,
      ends_at: endsAt,
      status: 'open',
      checkin_opens_at: opensAt,
      checkin_closes_at: endsAt,
      source: 'app',
    })
    .select('id')
    .single()

  if (error || !data) {
    redirect('/coach?error=save')
  }
  redirect(`/coach/session/${data.id}`)
}
