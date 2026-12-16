export const FP_TIME_ZONE = 'Asia/Singapore'

/** Today's date in Singapore as YYYY-MM-DD. */
export function todayInSingapore(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: FP_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now)
}

/** "4:00 pm" in Singapore time. */
export function formatTime(iso: string | null): string {
  if (!iso) return ''
  return new Intl.DateTimeFormat('en-SG', {
    timeZone: FP_TIME_ZONE,
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(iso))
}

/** Combines a Singapore date and HH:MM into an ISO timestamp. */
export function singaporeDateTime(date: string, time: string): string {
  return new Date(`${date}T${time}:00+08:00`).toISOString()
}

/** Late if checked in more than 10 minutes after the start (plan default). */
export const LATE_AFTER_MINUTES = 10

export function isLateNow(startsAt: string | null, now: Date = new Date()): boolean {
  if (!startsAt) return false
  return now.getTime() > new Date(startsAt).getTime() + LATE_AFTER_MINUTES * 60_000
}
