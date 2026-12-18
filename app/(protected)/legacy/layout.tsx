import Link from 'next/link'
import { Archive } from 'lucide-react'
import { requireAdmin } from '@/lib/auth'

/**
 * Legacy area (plan, 14 Dec): the old staff tools, kept for reference with all
 * their data. Admin-only and read-only: every page here passes canEdit={false}.
 * It keeps the old look on purpose so nobody mistakes it for the live system.
 */
export default async function LegacyLayout({ children }: { children: React.ReactNode }) {
  await requireAdmin()
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
        <Archive className="h-4 w-4 shrink-0" aria-hidden />
        <span>
          <strong>Legacy, read-only.</strong> Kept for reference. Nothing here can be changed.
        </span>
        <Link href="/legacy" className="ml-auto font-semibold underline underline-offset-2">
          All legacy tools
        </Link>
      </div>
      {children}
    </div>
  )
}
