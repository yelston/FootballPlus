export interface MonthlyReport {
  month: string
  totals: {
    sessions: number
    players: number
    checkins: number
    absences: number
    excused: number
    by_qr: number
    by_hand: number
    old_app: number
  }
  previous: { sessions: number; players: number; checkins: number; absences: number }
  teams: {
    id: string
    name: string
    sessions: number
    players: number
    checkins: number
    absences: number
    roster: number
    prev_checkins: number
  }[]
  new_players: number
  follow_ups: { opened: number; closed: number; open_now: number }
  champions: {
    active: number
    study_sessions: number
    study_checkins: number
    study_absences: number
    training_checkins: number
  }
  retention: { cohort: number; still: number }
}

/** Share of marked attendance that was "in"; null when nothing was marked. */
export function rate(ins: number, absences: number): number | null {
  const marked = ins + absences
  return marked > 0 ? Math.round((ins / marked) * 100) : null
}

export function pct(part: number, whole: number): number | null {
  return whole > 0 ? Math.round((part / whole) * 100) : null
}

export function monthKey(d: string) {
  return d.slice(0, 7)
}

export function shiftMonth(key: string, by: number) {
  const [y, m] = key.split('-').map(Number)
  const d = new Date(Date.UTC(y, m - 1 + by, 1))
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`
}

export function monthLabel(key: string) {
  const [y, m] = key.split('-').map(Number)
  return new Intl.DateTimeFormat('en-SG', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(Date.UTC(y, m - 1, 1))
  )
}
