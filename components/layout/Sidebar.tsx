'use client'

import Link from 'next/link'
import Image from 'next/image'
import { usePathname } from 'next/navigation'
import { useState } from 'react'
import { cn } from '@/lib/utils'
import {
  LayoutDashboard,
  ShieldCheck,
  NotebookPen,
  Star,
  Target,
  ClipboardCheck,
  Award,
  CalendarDays,
  Bell,
  BookHeart,
  Crown,
  Sprout,
  UserCircle,
  UsersRound,
  Calendar,
  LayoutList,
  LogOut,
  ChevronLeft,
  ChevronRight,
  Briefcase,
  Home,
  BarChart2,
  Trophy,
  FileBarChart,
  BookOpen,
  ClipboardList,
  ScrollText,
  Archive,
  ChevronDown,
  QrCode,
  type LucideIcon,
} from 'lucide-react'
import { useSidebar } from './SidebarContext'
import { createClient } from '@/lib/supabase/client'
import { forgetThisPhone } from '@/lib/push'
import { useRouter } from 'next/navigation'
import type { UserRole } from '@/lib/auth'

interface NavigationItem {
  name: string
  href: string
  icon: LucideIcon
  roles?: UserRole[]
}

interface NavigationGroup {
  label: string
  items: NavigationItem[]
}

// Everyone but board, who see totals only (Elston, 19 Dec).
const STAFF: UserRole[] = ['admin', 'coach', 'staff', 'volunteer']

const navigationGroups: NavigationGroup[] = [
  {
    label: 'Main',
    items: [
      { name: 'Dashboard', href: '/', icon: LayoutDashboard, roles: STAFF },
      { name: 'Check-in', href: '/coach', icon: QrCode, roles: STAFF },
      { name: 'Players', href: '/players', icon: UserCircle, roles: STAFF },
      { name: 'Teams', href: '/teams', icon: UsersRound, roles: STAFF },
      { name: 'Schedule', href: '/schedule', icon: CalendarDays, roles: STAFF },
      { name: 'Reminders', href: '/reminders', icon: Bell, roles: STAFF },
      { name: 'Reviews', href: '/reviews', icon: NotebookPen, roles: STAFF },
      { name: 'Points', href: '/points', icon: Star, roles: STAFF },
      { name: 'Challenges', href: '/challenges', icon: Target, roles: STAFF },
      { name: 'Stories', href: '/stories', icon: BookHeart, roles: STAFF },
      { name: 'Leaders', href: '/leaders', icon: Crown, roles: STAFF },
      { name: 'STAY', href: '/stay', icon: Sprout, roles: STAFF },
      { name: 'Surveys', href: '/surveys', icon: ClipboardCheck, roles: ['admin'] },
      { name: 'Monthly report', href: '/reporting/monthly', icon: FileBarChart, roles: ['admin', 'board', 'staff'] },
      { name: 'Reports', href: '/reporting', icon: BarChart2, roles: ['admin'] },
      { name: "President's Challenge", href: '/reporting/presidents-challenge', icon: Award, roles: ['admin'] },
      { name: 'League', href: '/league', icon: Trophy, roles: ['admin'] },
      { name: 'FP Team', href: '/fp-team', icon: ShieldCheck, roles: ['admin'] },
    ],
  },
  {
    // Old tools, kept read-only for reference (plan, 14 Dec). Admin-only, at the bottom.
    label: 'Legacy (read-only)',
    items: [
      { name: 'Attendance', href: '/legacy/attendance', icon: Calendar, roles: ['admin'] },
      { name: 'Teams Log', href: '/legacy/teams-log', icon: ClipboardList, roles: ['admin'] },
      { name: 'Funding Register', href: '/legacy/funding-register', icon: ScrollText, roles: ['admin'] },
      { name: 'Coaching', href: '/legacy/coaching', icon: BookOpen, roles: ['admin'] },
      { name: 'Staff Costing', href: '/legacy/staff', icon: Briefcase, roles: ['admin'] },
      { name: 'Literacy report', href: '/legacy/literacy', icon: BookOpen, roles: ['admin'] },
      { name: 'Staff metrics', href: '/legacy/staff-metrics', icon: Briefcase, roles: ['admin'] },
      { name: 'Positions', href: '/legacy/positions', icon: LayoutList, roles: ['admin'] },
      { name: 'Houses', href: '/legacy/house', icon: Home, roles: ['admin'] },
    ],
  },
]

interface SidebarProps {
  userRole: UserRole
}

export function Sidebar({ userRole }: SidebarProps) {
  const { isOpen, setIsOpen, isCollapsed, toggleCollapsed } = useSidebar()
  const pathname = usePathname()
  const router = useRouter()
  const [prefetched] = useState(() => new Set<string>())

  const handleLogout = async () => {
    const supabase = createClient()
    await forgetThisPhone((fn, args) => supabase.rpc(fn as never, args as never))
    await supabase.auth.signOut()
    router.push('/login')
    router.refresh()
  }

  const handlePrefetch = (href: string) => {
    if (prefetched.has(href)) {
      return
    }
    prefetched.add(href)
    router.prefetch(href)
  }

  const visibleGroups = navigationGroups
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => !item.roles || item.roles.includes(userRole)),
    }))
    .filter((group) => group.items.length > 0)

  // Design (Dec 2026): one flat list on near-black; the read-only Legacy group sits
  // apart at the bottom in grey so nobody mistakes it for the live system.
  const mainItems = visibleGroups.filter((g) => !g.label.startsWith('Legacy')).flatMap((g) => g.items)
  const legacyItems = visibleGroups.filter((g) => g.label.startsWith('Legacy')).flatMap((g) => g.items)
  const [legacyOpen, setLegacyOpen] = useState(() => !!pathname?.startsWith('/legacy'))

  // The longest matching link wins, so /reporting/monthly doesn't also light up Reports.
  const allHrefs = navigationGroups.flatMap((g) => g.items.map((i) => i.href))
  const matches = (href: string) => pathname === href || (href !== '/' && !!pathname?.startsWith(`${href}/`))
  const isActive = (href: string) =>
    matches(href) && !allHrefs.some((h) => h.length > href.length && h.startsWith(href) && matches(h))

  const navLink = (item: NavigationItem, muted = false) => {
    const Icon = item.icon
    const active = isActive(item.href)
    return (
      <Link
        key={item.href}
        href={item.href}
        onClick={() => setIsOpen(false)}
        onMouseEnter={() => handlePrefetch(item.href)}
        onFocus={() => handlePrefetch(item.href)}
        title={isCollapsed ? item.name : undefined}
        aria-current={active ? 'page' : undefined}
        className={cn(
          'flex min-h-[44px] items-center rounded-[10px] px-3 text-[15px] transition-colors',
          isCollapsed ? 'justify-center' : 'gap-3',
          active
            ? 'bg-[#262626] font-semibold text-white'
            : muted
              ? 'text-[#8A8A8A] hover:bg-white/5 hover:text-[#D4D4D4]'
              : 'text-[#D4D4D4] hover:bg-white/5 hover:text-white'
        )}
      >
        <Icon className={cn('shrink-0', muted ? 'h-4 w-4' : 'h-5 w-5')} aria-hidden />
        {!isCollapsed && <span className="truncate">{item.name}</span>}
      </Link>
    )
  }

  return (
    <>
      {isOpen && <div className="fixed inset-0 z-40 bg-black/50 lg:hidden" onClick={() => setIsOpen(false)} />}

      <aside
        className={cn(
          'fixed left-0 top-0 z-40 h-screen bg-fp-ink text-white transition-[transform,width] duration-300 lg:translate-x-0 print:hidden',
          isCollapsed ? 'lg:w-16' : 'lg:w-64',
          'w-64',
          isOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        )}
      >
        <div className="flex h-full flex-col">
          <div className={cn('flex h-20 items-center', isCollapsed ? 'justify-center px-2' : 'px-6')}>
            <Link href="/" onClick={() => setIsOpen(false)} aria-label="Football Plus home">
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

          <nav className={cn('flex-1 space-y-1 overflow-y-auto pb-4', isCollapsed ? 'px-2' : 'px-4')}>
            {mainItems.map((item) => navLink(item))}

            {legacyItems.length > 0 && (
              <div className="pt-6">
                {isCollapsed ? (
                  legacyItems.map((item) => navLink(item, true))
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => setLegacyOpen((o) => !o)}
                      aria-expanded={legacyOpen}
                      className="flex min-h-[44px] w-full items-center gap-3 rounded-[10px] px-3 text-left text-sm text-[#8A8A8A] hover:bg-white/5 hover:text-[#D4D4D4]"
                    >
                      <Archive className="h-4 w-4 shrink-0" aria-hidden />
                      <span className="flex-1">Legacy (read-only)</span>
                      <ChevronDown className={cn('h-4 w-4 transition-transform', legacyOpen && 'rotate-180')} aria-hidden />
                    </button>
                    {legacyOpen && <div className="space-y-1 pl-2">{legacyItems.map((item) => navLink(item, true))}</div>}
                  </>
                )}
              </div>
            )}
          </nav>

          <div className={cn('space-y-1 border-t border-white/10 py-3', isCollapsed ? 'px-2' : 'px-4')}>
            {navLink({ name: 'My profile', href: '/profile', icon: UserCircle })}
            <button
              type="button"
              onClick={handleLogout}
              title={isCollapsed ? 'Sign out' : undefined}
              className={cn(
                'flex min-h-[44px] w-full items-center rounded-[10px] px-3 text-[15px] text-[#D4D4D4] hover:bg-white/5 hover:text-white',
                isCollapsed ? 'justify-center' : 'gap-3'
              )}
            >
              <LogOut className="h-5 w-5 shrink-0" aria-hidden />
              {!isCollapsed && 'Sign out'}
            </button>
          </div>

          <button
            onClick={toggleCollapsed}
            className="absolute -right-4 top-1/2 z-50 hidden h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full border border-fp-line bg-card text-fp-ink shadow-sm transition-colors hover:bg-secondary lg:flex"
            aria-label={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {isCollapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
        </div>
      </aside>
    </>
  )
}
