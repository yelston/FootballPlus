import Link from 'next/link'
import { redirect } from 'next/navigation'
import { ChevronLeft } from 'lucide-react'
import { getCurrentUser } from '@/lib/auth'
import { FindPlayer } from '@/components/coach/FindPlayer'

export default async function FindPlayerPage() {
  const user = await getCurrentUser()
  if (!user) redirect('/login')
  return (
    <div className="mx-auto max-w-md space-y-4 pb-24">
      <Link href="/coach" className="inline-flex min-h-[44px] items-center gap-1 text-sm font-medium text-fp-ink-2 hover:text-fp-ink">
        <ChevronLeft className="h-4 w-4" /> Check-in
      </Link>
      <h1 className="font-display text-[34px] text-fp-ink">Check player by name</h1>
      <FindPlayer />
    </div>
  )
}
