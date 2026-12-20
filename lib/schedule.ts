/** Team schedule, one-off dates and "can't come" notices (043). */

export type AbsenceReason = 'sick' | 'exams' | 'no_transport' | 'other'
export type ItemKind = 'training' | 'match' | 'other'

export const reasonLabel: Record<AbsenceReason, string> = {
  sick: 'Sick',
  exams: 'Exams',
  no_transport: 'No transport',
  other: 'Other',
}

export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const

export interface FamilyItem {
  player_id: string
  first_name: string
  preferred_name: string | null
  team_id: string
  team_name: string
  item_date: string
  kind: ItemKind
  starts_at: string | null
  ends_at: string | null
  title: string | null
  opponent: string | null
  location: string | null
  notes: string | null
  cancelled: boolean
  absence_reason: AbsenceReason | null
}

export interface TeamItem {
  item_date: string
  kind: ItemKind
  starts_at: string | null
  ends_at: string | null
  title: string | null
  opponent: string | null
  location: string | null
  notes: string | null
  event_id: string | null
  cancelled: boolean
}

export interface ScheduleSlot {
  id: string
  weekday: number
  starts_at: string
  ends_at: string
  location: string | null
}

/** "16:00:00" -> "4pm", "16:30:00" -> "4:30pm". */
export function clock(t: string | null) {
  if (!t) return ''
  const [h, m] = t.split(':').map(Number)
  const suffix = h >= 12 ? 'pm' : 'am'
  const hour = h % 12 || 12
  return m ? `${hour}:${String(m).padStart(2, '0')}${suffix}` : `${hour}${suffix}`
}

export function timeRange(a: string | null, b: string | null) {
  if (!a) return ''
  return b ? `${clock(a)} to ${clock(b)}` : clock(a)
}

/** "2026-12-22" -> "Tue 22 Dec"; today and tomorrow by name. */
export function dayLabel(date: string, today: string) {
  if (date === today) return 'Today'
  const t = new Date(`${today}T00:00:00Z`)
  t.setUTCDate(t.getUTCDate() + 1)
  if (date === t.toISOString().slice(0, 10)) return 'Tomorrow'
  return new Intl.DateTimeFormat('en-SG', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${date}T00:00:00Z`))
}

export function itemTitle(i: { kind: ItemKind; title: string | null; opponent: string | null }) {
  if (i.kind === 'match') return i.opponent ? `Match v ${i.opponent}` : i.title || 'Match'
  if (i.kind === 'other') return i.title || 'Team event'
  return i.title || 'Training'
}
