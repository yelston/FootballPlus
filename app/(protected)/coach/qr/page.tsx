import Link from 'next/link'
import { redirect } from 'next/navigation'
import { ChevronLeft } from 'lucide-react'
import { getCurrentUser } from '@/lib/auth'
import { QrPanel } from '@/components/coach/QrPanel'

export default async function CoachQrPage() {
  const user = await getCurrentUser()
  if (!user) redirect('/login')

  return (
    <div className="mx-auto max-w-xl space-y-5 pb-24">
      <Link href="/coach" className="inline-flex items-center gap-1 text-sm font-medium text-fp-ink-2 hover:text-fp-ink">
        <ChevronLeft className="h-4 w-4" /> Today
      </Link>
      <h1 className="font-display text-4xl text-fp-ink">Check-in QR</h1>
      <QrPanel />
    </div>
  )
}
