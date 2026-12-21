'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { LogOut, Menu, UserCircle } from 'lucide-react'
import { TabBar } from '@/components/fp'
import { activeHref, navigationFor } from '@/lib/navigation'
import type { UserRole } from '@/lib/auth'
import { useSidebar } from './SidebarContext'
import { useSignOut } from './useSignOut'

/** Phones and tablets: the daily screens plus Menu, always within thumb reach. */
export function PhoneTabBar({ userRole }: { userRole: UserRole }) {
  const active = activeHref(usePathname())
  const { counts } = useSidebar()
  const { daily } = navigationFor(userRole)
  const waiting = counts.families + counts.reviews + counts.challenges > 0
  return (
    <TabBar
      className="print:hidden"
      items={[
        ...daily.map((i) => ({ label: i.name, href: i.href, icon: i.icon, active: i.href === active })),
        // Every screen that isn't a tab of its own lives under Menu.
        { label: 'Menu', href: '/menu', icon: Menu, active: !daily.some((i) => i.href === active), dot: waiting },
      ]}
    />
  )
}

/** Board accounts have one page, so they get a plain top bar instead of tabs. */
export function BoardTopBar() {
  const signOut = useSignOut()
  return (
    <header className="sticky top-0 z-30 flex h-14 items-center gap-1 bg-fp-ink pl-4 pr-2 text-white lg:hidden print:hidden">
      <Link href="/reporting/monthly" className="flex-1 font-display text-xl">
        Football Plus
      </Link>
      <Link href="/profile" aria-label="My profile" className="flex h-11 w-11 items-center justify-center rounded-full active:bg-white/10">
        <UserCircle className="h-5 w-5" aria-hidden />
      </Link>
      <button type="button" onClick={signOut} aria-label="Sign out" className="flex h-11 w-11 items-center justify-center rounded-full active:bg-white/10">
        <LogOut className="h-5 w-5" aria-hidden />
      </button>
    </header>
  )
}
