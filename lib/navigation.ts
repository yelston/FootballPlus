import {
  Archive,
  Award,
  BarChart2,
  Bell,
  BookHeart,
  CalendarDays,
  ClipboardCheck,
  ClipboardList,
  Crown,
  FileBarChart,
  LayoutDashboard,
  NotebookPen,
  QrCode,
  ShieldCheck,
  Sprout,
  Star,
  Target,
  Trophy,
  UserCircle,
  Users,
  UsersRound,
  type LucideIcon,
} from 'lucide-react'
import type { UserRole } from '@/lib/auth'

/**
 * The one list of staff screens (menu plan, 22 Dec 2026). The phone tab bar, the phone
 * Menu page and the computer side menu all read it, so they always match.
 *
 * Adding a feature: put it inside an existing screen if it fits there, otherwise in a
 * group below. The daily list stays at four, because the phone tab bar has five places.
 */

/** Items that can show how many things are waiting. */
export type CountKey = 'families' | 'reviews' | 'challenges'
export type MenuCounts = Record<CountKey, number>

export interface NavItem {
  name: string
  href: string
  icon: LucideIcon
  roles: UserRole[]
  count?: CountKey
}

export interface NavGroup {
  label: string
  icon: LucideIcon
  items: NavItem[]
}

// Everyone but board, who see totals only (Elston, 19 Dec).
const STAFF: UserRole[] = ['admin', 'coach', 'staff', 'volunteer']
const NOT_ADMIN: UserRole[] = ['coach', 'staff', 'volunteer']
const ADMIN: UserRole[] = ['admin']

const daily: NavItem[] = [
  { name: 'Home', href: '/', icon: LayoutDashboard, roles: STAFF },
  { name: 'Check-in', href: '/coach', icon: QrCode, roles: STAFF },
  { name: 'Players', href: '/players', icon: UserCircle, roles: STAFF },
  { name: 'Teams', href: '/teams', icon: UsersRound, roles: STAFF },
]

const groups: NavGroup[] = [
  {
    label: 'Teams & families',
    icon: Users,
    items: [
      { name: 'Schedule', href: '/schedule', icon: CalendarDays, roles: STAFF },
      { name: 'Reviews', href: '/reviews', icon: NotebookPen, roles: STAFF, count: 'reviews' },
      { name: 'Families', href: '/coach/families', icon: Users, roles: STAFF, count: 'families' },
      { name: 'STAY', href: '/stay', icon: Sprout, roles: STAFF },
    ],
  },
  {
    label: 'Player growth',
    icon: Star,
    items: [
      { name: 'Points', href: '/points', icon: Star, roles: STAFF },
      { name: 'Challenges', href: '/challenges', icon: Target, roles: STAFF, count: 'challenges' },
      { name: 'Leaders', href: '/leaders', icon: Crown, roles: STAFF },
      { name: 'Stories', href: '/stories', icon: BookHeart, roles: STAFF },
    ],
  },
  {
    label: 'League',
    icon: Trophy,
    items: [
      { name: 'Match day', href: '/league/matchday', icon: Trophy, roles: ADMIN },
      { name: 'League teams', href: '/league', icon: ClipboardList, roles: ADMIN },
    ],
  },
  {
    label: 'Reports',
    icon: FileBarChart,
    items: [
      { name: 'Monthly report', href: '/reporting/monthly', icon: FileBarChart, roles: ['admin', 'board', 'staff'] },
      { name: "President's Challenge", href: '/reporting/presidents-challenge', icon: Award, roles: ADMIN },
      { name: 'Detailed reports', href: '/reporting', icon: BarChart2, roles: ADMIN },
      { name: 'Surveys', href: '/surveys', icon: ClipboardCheck, roles: ADMIN },
    ],
  },
  {
    label: 'Admin',
    icon: ShieldCheck,
    items: [
      { name: 'Reminders', href: '/reminders', icon: Bell, roles: ADMIN },
      { name: 'FP Team', href: '/fp-team', icon: ShieldCheck, roles: ADMIN },
      // The old tools, read-only. /legacy lists all of them.
      { name: 'Legacy', href: '/legacy', icon: Archive, roles: ADMIN },
    ],
  },
  {
    label: 'My settings',
    icon: Bell,
    items: [{ name: 'Reminders', href: '/reminders', icon: Bell, roles: NOT_ADMIN }],
  },
]

export function navigationFor(role: UserRole): { daily: NavItem[]; groups: NavGroup[] } {
  const visible = (items: NavItem[]) => items.filter((i) => i.roles.includes(role))
  return {
    daily: visible(daily),
    groups: groups.map((g) => ({ ...g, items: visible(g.items) })).filter((g) => g.items.length > 0),
  }
}

const allHrefs = [...daily, ...groups.flatMap((g) => g.items)].map((i) => i.href)

/** The menu link a page belongs to. The longest match wins: /coach/families is Families, not Check-in. */
export function activeHref(pathname: string | null): string | null {
  if (!pathname) return null
  return allHrefs
    .filter((h) => pathname === h || (h !== '/' && pathname.startsWith(`${h}/`)))
    .reduce<string | null>((best, h) => (!best || h.length > best.length ? h : best), null)
}
