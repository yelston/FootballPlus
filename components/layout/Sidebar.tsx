'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import { usePathname } from 'next/navigation'
import { ChevronDown, ChevronLeft, ChevronRight, LogOut, UserCircle } from 'lucide-react'
import { cn } from '@/lib/utils'
import { activeHref, navigationFor, type NavGroup, type NavItem } from '@/lib/navigation'
import type { UserRole } from '@/lib/auth'
import { CountBadge } from './CountBadge'
import { useSidebar } from './SidebarContext'
import { useSignOut } from './useSignOut'

type SideLink = Pick<NavItem, 'name' | 'href' | 'icon' | 'count'>

/** Computers only: daily screens on top, the rest in folding groups. Phones use the tab bar. */
export function Sidebar({ userRole }: { userRole: UserRole }) {
  const { isCollapsed, toggleCollapsed, counts } = useSidebar()
  const pathname = usePathname()
  const signOut = useSignOut()
  const { daily, groups } = navigationFor(userRole)

  const active = pathname?.startsWith('/profile') ? '/profile' : activeHref(pathname)
  const activeGroup = groups.find((g) => g.items.some((i) => i.href === active))?.label ?? null
  const [openGroup, setOpenGroup] = useState<string | null>(activeGroup)
  // Moving to a page opens the group it is in.
  useEffect(() => {
    if (activeGroup) setOpenGroup(activeGroup)
  }, [activeGroup, pathname])

  const rowClass = cn(
    'flex min-h-[44px] w-full items-center rounded-[10px] px-3 text-left text-[15px] transition-colors',
    isCollapsed ? 'justify-center' : 'gap-3'
  )
  const idle = 'text-[#D4D4D4] hover:bg-white/5 hover:text-white'
  const current = 'bg-[#262626] font-semibold text-white'
  const dot = <span className="h-2 w-2 shrink-0 rounded-full bg-fp-red" aria-hidden />

  const link = ({ name, href, icon: Icon, count }: SideLink, nested = false) => (
    <Link
      key={href}
      href={href}
      title={isCollapsed ? name : undefined}
      aria-current={active === href ? 'page' : undefined}
      className={cn(rowClass, active === href ? current : idle, nested && 'min-h-[40px]')}
    >
      {!nested && <Icon className="h-5 w-5 shrink-0" aria-hidden />}
      {!isCollapsed && <span className="truncate">{name}</span>}
      {!isCollapsed && count && <CountBadge count={counts[count]} />}
    </Link>
  )

  const group = (g: NavGroup) => {
    if (g.items.length === 1) return link(g.items[0])
    const open = !isCollapsed && openGroup === g.label
    const waiting = g.items.some((i) => i.count && counts[i.count] > 0)
    const Icon = g.icon
    return (
      <div key={g.label}>
        <button
          type="button"
          title={isCollapsed ? g.label : undefined}
          aria-label={waiting ? `${g.label}, something is waiting` : g.label}
          aria-expanded={open}
          onClick={() => {
            // Collapsed to icons there is no room for the links, so widen the menu first.
            if (isCollapsed) toggleCollapsed()
            setOpenGroup(open ? null : g.label)
          }}
          className={cn(rowClass, isCollapsed && activeGroup === g.label ? current : idle)}
        >
          <Icon className="h-5 w-5 shrink-0" aria-hidden />
          {!isCollapsed && (
            <>
              <span className="flex-1 truncate">{g.label}</span>
              {waiting && !open && dot}
              <ChevronDown className={cn('h-4 w-4 shrink-0 transition-transform', !open && '-rotate-90')} aria-hidden />
            </>
          )}
        </button>
        {open && <div className="mt-1 space-y-1 pl-8">{g.items.map((i) => link(i, true))}</div>}
      </div>
    )
  }

  return (
    <aside
      className={cn(
        'fixed left-0 top-0 z-40 hidden h-screen bg-fp-ink text-white transition-[width] duration-300 lg:block print:hidden',
        isCollapsed ? 'w-16' : 'w-64'
      )}
    >
      <div className="flex h-full flex-col">
        <div className={cn('flex h-20 shrink-0 items-center', isCollapsed ? 'justify-center px-2' : 'px-6')}>
          <Link href="/" aria-label="Football Plus home">
            <Image
              src="/images/logo/FP Logo.png"
              alt="Football Plus"
              width={isCollapsed ? 32 : 72}
              height={isCollapsed ? 32 : 72}
              className={cn('h-auto object-contain brightness-0 invert', isCollapsed ? 'w-8' : 'w-[72px]')}
              priority
            />
          </Link>
        </div>

        <nav aria-label="Main" className={cn('flex-1 space-y-1 overflow-y-auto pb-4', isCollapsed ? 'px-2' : 'px-4')}>
          {daily.map((i) => link(i))}
          {daily.length > 0 && <hr className="!my-3 border-white/10" />}
          {groups.map(group)}
        </nav>

        <div className={cn('space-y-1 border-t border-white/10 py-3', isCollapsed ? 'px-2' : 'px-4')}>
          {link({ name: 'My profile', href: '/profile', icon: UserCircle })}
          <button type="button" onClick={signOut} title={isCollapsed ? 'Sign out' : undefined} className={cn(rowClass, idle)}>
            <LogOut className="h-5 w-5 shrink-0" aria-hidden />
            {!isCollapsed && 'Sign out'}
          </button>
        </div>

        <button
          onClick={toggleCollapsed}
          className="absolute -right-4 top-1/2 z-50 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full border border-fp-line bg-card text-fp-ink shadow-sm transition-colors hover:bg-secondary"
          aria-label={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {isCollapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
        </button>
      </div>
    </aside>
  )
}
