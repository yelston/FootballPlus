'use client'

import Link from 'next/link'
import { LogOut, UserCircle } from 'lucide-react'
import { navigationFor } from '@/lib/navigation'
import type { UserRole } from '@/lib/auth'
import { CountBadge } from './CountBadge'
import { useSidebar } from './SidebarContext'
import { useSignOut } from './useSignOut'

/** The Menu tab: every screen that isn't a tab, as large buttons under group headings. */
export function MenuPage({ userRole }: { userRole: UserRole }) {
  const { counts } = useSidebar()
  const signOut = useSignOut()
  const { groups } = navigationFor(userRole)
  return (
    <div className="mx-auto max-w-xl">
      <div className="flex items-center justify-between">
        <h1 className="font-display text-4xl text-fp-ink">Menu</h1>
        <Link href="/profile" className="flex min-h-[44px] items-center gap-2 rounded-full bg-card px-4 text-sm font-semibold text-fp-ink active:bg-secondary">
          <UserCircle className="h-[18px] w-[18px]" aria-hidden /> My profile
        </Link>
      </div>

      <nav aria-label="All screens">
        {groups.map((g) => (
          <section key={g.label} aria-label={g.label}>
            <h2 className="mx-0.5 mb-1.5 mt-3 text-xs font-bold uppercase tracking-wide text-fp-ink-3">{g.label}</h2>
            <ul className="grid grid-cols-2 gap-1.5">
              {g.items.map(({ name, href, icon: Icon, count }) => (
                <li key={href}>
                  <Link
                    href={href}
                    className="flex h-full min-h-[46px] items-center gap-2.5 rounded-xl bg-card px-3 py-1 text-[14.5px] font-semibold leading-tight text-fp-ink active:bg-secondary max-[359px]:gap-1.5 max-[359px]:px-2 max-[359px]:text-[13px]"
                  >
                    <Icon className="h-5 w-5 shrink-0 text-fp-red-press" aria-hidden />
                    <span className="min-w-0">{name}</span>
                    {count && <CountBadge count={counts[count]} />}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </nav>

      <button
        type="button"
        onClick={signOut}
        className="mx-auto mt-1 flex min-h-[44px] items-center gap-2 px-4 text-sm font-semibold text-fp-ink-2"
      >
        <LogOut className="h-[18px] w-[18px]" aria-hidden /> Sign out
      </button>
    </div>
  )
}
