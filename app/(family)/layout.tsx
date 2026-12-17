import Link from 'next/link'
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
            <SignOutButton />
          </div>
        </header>
        <main className="mx-auto max-w-md px-5 pb-16 pt-6">{children}</main>
      </div>
    </ToastProvider>
  )
}
