import Link from 'next/link'
import { redirect } from 'next/navigation'
import { ChevronLeft } from 'lucide-react'
import { getCurrentUser, getUserAssignedTeamIds } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { untyped } from '@/lib/checkin/db'
import { FamilyReview, type PendingLink, type TeamCode } from '@/components/coach/FamilyReview'

export default async function CoachFamiliesPage() {
  const user = await getCurrentUser()
  if (!user) redirect('/login')
  const db = untyped(createClient())

  const { data: allTeams } = await db.from('teams').select('id, name, join_code').order('name')
  const teamIds =
    user.role === 'admin' ? (allTeams || []).map((t: { id: string }) => t.id) : await getUserAssignedTeamIds(user.id)
  const teams = ((allTeams || []) as TeamCode[]).filter((t) => teamIds.includes(t.id))

  let pending: PendingLink[] = []
  if (teams.length > 0) {
    const { data: links } = await db
      .from('family_links')
      .select('id, team_id, child_first_name, child_last_name, child_dob, relationship, created_at')
      .eq('status', 'pending')
      .in('team_id', teams.map((t) => t.id))
      .order('created_at')
    const rows = (links || []) as Omit<PendingLink, 'candidates' | 'team_name'>[]

    // Suggest existing players: same date of birth, or same first and last name.
    if (rows.length > 0) {
      const dobs = [...new Set(rows.map((r) => r.child_dob))]
      const { data: byDob } = await db
        .from('players')
        .select('id, firstName, lastName, preferredName, dob')
        .in('dob', dobs)
      const candidatesFor = async (r: (typeof rows)[number]) => {
        const { data: byName } = await db
          .from('players')
          .select('id, firstName, lastName, preferredName, dob')
          .ilike('firstName', r.child_first_name.trim())
          .ilike('lastName', r.child_last_name.trim())
        const all = [...(byName || []), ...((byDob || []) as { dob: string }[]).filter((p) => p.dob === r.child_dob)]
        const seen = new Set<string>()
        return (all as PendingLink['candidates']).filter((p) => (seen.has(p.id) ? false : (seen.add(p.id), true)))
      }
      pending = await Promise.all(
        rows.map(async (r) => ({
          ...r,
          team_name: teams.find((t) => t.id === r.team_id)?.name || '',
          candidates: await candidatesFor(r),
        }))
      )
    }
  }

  return (
    <div className="mx-auto max-w-xl space-y-6 pb-24">
      <Link href="/coach" className="inline-flex items-center gap-1 text-sm font-medium text-fp-ink-2 hover:text-fp-ink">
        <ChevronLeft className="h-4 w-4" /> Today
      </Link>
      <div>
        <h1 className="font-display text-4xl text-fp-ink">Families</h1>
        <p className="mt-1 text-[15px] text-fp-ink-2">
          Share your team code with parents. Check each child here before they can check in.
        </p>
      </div>
      <FamilyReview teams={teams} pending={pending} />
    </div>
  )
}
