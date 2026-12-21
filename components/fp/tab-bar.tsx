'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import type { LucideIcon } from 'lucide-react'
import { cn } from '@/lib/utils'

export interface TabBarItem {
  label: string
  href: string
  icon: LucideIcon
  /** Overrides the path match, for tabs that stand for several pages. */
  active?: boolean
  /** Red dot: something is waiting inside. */
  dot?: boolean
}

/** Bottom navigation for phones, within thumb reach, with safe-area padding for notched phones. */
export function TabBar({ items, className }: { items: TabBarItem[]; className?: string }) {
  const pathname = usePathname()
  return (
    <nav
      aria-label="Main"
      className={cn(
        'fixed inset-x-0 bottom-0 z-30 grid border-t border-fp-line bg-card px-2 pt-1.5 pb-[max(env(safe-area-inset-bottom),8px)] lg:hidden',
        className
      )}
      style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}
    >
      {items.map((item) => {
        const active = item.active ?? (pathname === item.href || (item.href !== '/' && !!pathname?.startsWith(item.href)))
        const Icon = item.icon
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? 'page' : undefined}
            className={cn(
              'flex min-h-[52px] flex-col items-center justify-center gap-1 text-[11px] font-semibold',
              active ? 'text-fp-red-press' : 'text-fp-ink-2'
            )}
          >
            <span className="relative">
              <Icon className="h-6 w-6" aria-hidden="true" />
              {item.dot && <span className="absolute -right-1.5 -top-0.5 h-2.5 w-2.5 rounded-full border-2 border-card bg-fp-red-press" aria-hidden="true" />}
            </span>
            {item.label}
            {item.dot && <span className="sr-only">, something is waiting</span>}
          </Link>
        )
      })}
    </nav>
  )
}
