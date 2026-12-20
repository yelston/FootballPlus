import Link from 'next/link'
import { ChevronLeft } from 'lucide-react'
import { RemindersSettings } from '@/components/push/RemindersSettings'

/** Turn reminders on for this phone and choose which ones (044). */
export default function FamilyRemindersPage() {
  return (
    <div className="space-y-4">
      <Link href="/family" className="inline-flex items-center gap-1 text-sm font-semibold text-fp-ink-2">
        <ChevronLeft className="h-4 w-4" /> Home
      </Link>
      <div>
        <h1 className="font-display text-4xl text-fp-ink">Reminders</h1>
        <p className="mt-1 text-[15px] text-fp-ink-2">Get a message on this phone before training and matches, and when the coach approves a reward.</p>
      </div>
      <RemindersSettings audience="family" />
    </div>
  )
}
