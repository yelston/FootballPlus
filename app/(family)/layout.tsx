import Link from 'next/link'
import { Bell } from 'lucide-react'
import { ToastProvider } from '@/components/ui/toast'
import { SignOutButton } from '@/components/family/SignOutButton'

export default function FamilyLayout({ children }: { children: React.ReactNode }) {
  return (
    <ToastProvider>
      <div className="min-h-screen bg-fp-page">
        <header className="sticky top-0 z-10 bg-fp-red text-white">
          <div className="mx-auto flex h-14 max-w-md items-center justify-between px-5">
            <Link href="/family" className="font-display text-2xl">
              Football Plus
            </Link>
            <div className="flex items-center gap-1">
              <Link href="/family/reminders" aria-label="Reminders" className="flex h-11 w-11 items-center justify-center rounded-full active:bg-white/10">
                <Bell className="h-5 w-5" />
              </Link>
              <SignOutButton />
            </div>
          </div>
        </header>
        <main className="mx-auto max-w-md px-5 pb-16 pt-6">{children}</main>
      </div>
    </ToastProvider>
  )
}
