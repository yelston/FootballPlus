import Link from 'next/link'
import { getFamily } from '@/lib/family'
import { CheckInClient } from '@/components/family/CheckInClient'

export default async function CheckInPage({ searchParams }: { searchParams: { k?: string } }) {
  const { players } = await getFamily()
  const code = (searchParams.k || '').toUpperCase().replace(/[^A-Z0-9]/g, '')

  if (!code) {
    return (
      <div className="space-y-4 rounded-card bg-card p-5">
        <p className="font-display text-2xl text-fp-ink">No code found</p>
        <Link href="/scan" className="font-semibold text-fp-red-dark">
          Scan again
        </Link>
      </div>
    )
  }

  if (players.length === 0) {
    return (
      <div className="space-y-3 rounded-card bg-card p-5">
        <p className="font-display text-2xl text-fp-ink">Not set up yet</p>
        <p className="text-[15px] text-fp-ink-2">
          Your coach needs to confirm your child before check-in works. Ask them at this session; your coach can tick
          you in by hand today.
        </p>
        <Link href="/family" className="font-semibold text-fp-red-dark">
          Back
        </Link>
      </div>
    )
  }

  return <CheckInClient code={code} players={players} />
}
