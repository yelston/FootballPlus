'use client'

import { createContext, useContext, useEffect, useRef, useState } from 'react'
import { usePathname } from 'next/navigation'
import { cn } from '@/lib/utils'
import { createClient } from '@/lib/supabase/client'
import { untyped } from '@/lib/checkin/db'
import type { MenuCounts } from '@/lib/navigation'

const NO_COUNTS: MenuCounts = { families: 0, reviews: 0, challenges: 0 }
const COUNTS_FRESH_MS = 60_000

interface SidebarContextValue {
  isCollapsed: boolean
  toggleCollapsed: () => void
  counts: MenuCounts
}

const SidebarContext = createContext<SidebarContextValue | null>(null)

/** What is waiting on my teams. A missing function or a failed call counts as nothing. */
async function loadCounts(): Promise<MenuCounts> {
  const db = untyped(createClient())
  const [families, reviews, challenges] = await Promise.all([
    db.from('family_links').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
    db.rpc('review_status'),
    db.rpc('challenges_waiting'),
  ])
  const due = ((reviews.data || []) as { player_id: string; my_team: boolean; due: boolean }[]).filter((r) => r.my_team && r.due)
  return {
    families: families.count || 0,
    reviews: new Set(due.map((r) => r.player_id)).size,
    challenges: ((challenges.data || []) as unknown[]).length,
  }
}

/** Counts refresh when Menu opens, otherwise at most once a minute as people move around. */
function useMenuCounts(enabled: boolean): MenuCounts {
  const pathname = usePathname()
  const [counts, setCounts] = useState(NO_COUNTS)
  const loadedAt = useRef(0)
  useEffect(() => {
    if (!enabled) return
    if (pathname !== '/menu' && Date.now() - loadedAt.current < COUNTS_FRESH_MS) return
    loadedAt.current = Date.now()
    loadCounts().then(setCounts, () => {})
  }, [enabled, pathname])
  return counts
}

export function SidebarProvider({ showCounts, children }: { showCounts: boolean; children: React.ReactNode }) {
  const [isCollapsed, setIsCollapsed] = useState(false)
  const toggleCollapsed = () => setIsCollapsed((c) => !c)
  const counts = useMenuCounts(showCounts)
  return <SidebarContext.Provider value={{ isCollapsed, toggleCollapsed, counts }}>{children}</SidebarContext.Provider>
}

export function useSidebar() {
  const ctx = useContext(SidebarContext)
  if (!ctx) throw new Error('useSidebar must be used within SidebarProvider')
  return ctx
}

export function SidebarAwareMain({ children }: { children: React.ReactNode }) {
  const { isCollapsed } = useSidebar()
  return (
    <main
      className={cn(
        'flex-1 min-w-0 overflow-x-clip transition-[margin] duration-300 print:!ml-0',
        isCollapsed ? 'lg:ml-16' : 'lg:ml-64'
      )}
    >
      {children}
    </main>
  )
}
