import { redirect } from 'next/navigation'
import { JoinTeamForm } from '@/components/family/JoinTeamForm'
import { getParentMode } from '@/lib/family'

export default async function JoinPage({ searchParams }: { searchParams: { code?: string } }) {
  // Adding a child is a Parent mode action once the family has a PIN.
  const parent = await getParentMode()
  if (!parent.unlocked) {
    const back = searchParams.code ? `/join?code=${searchParams.code}` : '/join'
    redirect(`/family/parent?next=${encodeURIComponent(back)}`)
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-4xl text-fp-ink">Join a team</h1>
        <p className="mt-1 text-[15px] text-fp-ink-2">
          Enter the team code from your coach, then your child&apos;s details. The coach confirms them before check-in
          works.
        </p>
      </div>
      <JoinTeamForm initialCode={searchParams.code || ''} />
    </div>
  )
}
