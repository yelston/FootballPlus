import { createClient } from '@/lib/supabase/server'
import { LiteracyTab } from '@/components/reporting/LiteracyTab'
import type { Database } from '@/types/database'

type PlayerLiteracyRow = Pick<
  Database['public']['Tables']['players']['Row'],
  | 'id'
  | 'firstName'
  | 'lastName'
  | 'preferredName'
  | 'literacyEnrolled'
  | 'literacyReadingBaseline'
  | 'literacyReadingCurrent'
  | 'literacyReadingImprovement'
  | 'literacySessionsAttended'
>
type LiteracySessionRow = Database['public']['Tables']['literacy_sessions']['Row']

/** Old Reporting > Literacy tab, moved to Legacy (19 Dec). Read-only view. */
export default async function LegacyLiteracyPage() {
  const supabase = createClient()
  const [{ data: players }, { data: sessions }] = await Promise.all([
    supabase
      .from('players')
      .select('id, firstName, lastName, preferredName, literacyEnrolled, literacyReadingBaseline, literacyReadingCurrent, literacyReadingImprovement, literacySessionsAttended')
      .order('firstName')
      .returns<PlayerLiteracyRow[]>(),
    supabase.from('literacy_sessions').select('*').order('date', { ascending: true }).returns<LiteracySessionRow[]>(),
  ])
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold">Literacy report</h1>
        <p className="text-muted-foreground">Reading levels and literacy sessions, from the old Reports page.</p>
      </div>
      <LiteracyTab players={players ?? []} sessions={sessions ?? []} />
    </div>
  )
}
