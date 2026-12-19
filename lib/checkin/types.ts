// Row shapes for the session tables added in migrations 020 and 021.
// (types/database.ts is generated and doesn't include them yet.)

export type SessionStatus = 'scheduled' | 'open' | 'closed' | 'confirmed' | 'cancelled'
export type CheckinStatus = 'present' | 'late' | 'absent' | 'excused'
export type CheckinMethod = 'qr' | 'team_list' | 'team_sheet' | 'coach_manual' | 'legacy_import' | 'auto'

export interface SessionRow {
  id: string
  team_id: string | null
  type: 'training' | 'study' | 'match_day' | 'stay_session'
  session_date: string
  starts_at: string | null
  ends_at: string | null
  location: string | null
  status: SessionStatus
  checkin_interval_seconds: number
  source: 'app' | 'legacy'
}

export interface SessionAttendanceRow {
  id: string
  session_id: string
  player_id: string
  status: CheckinStatus
  reason: 'sick' | 'exams' | 'no_transport' | 'other' | null
  reason_note: string | null
  method: CheckinMethod
  checked_in_at: string | null
}

export interface RosterPlayer {
  id: string
  firstName: string
  lastName: string
  preferredName: string | null
}
