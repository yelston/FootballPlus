import { JoinTeamForm } from '@/components/family/JoinTeamForm'

export default function JoinPage({ searchParams }: { searchParams: { code?: string } }) {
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
