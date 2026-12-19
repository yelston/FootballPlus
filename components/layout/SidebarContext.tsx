'use client'

import { createContext, useContext, useState } from 'react'
import { Menu, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

interface SidebarContextValue {
  isOpen: boolean
  setIsOpen: (open: boolean) => void
  isCollapsed: boolean
  toggleCollapsed: () => void
}

const SidebarContext = createContext<SidebarContextValue | null>(null)

export function SidebarProvider({ children }: { children: React.ReactNode }) {
  const [isOpen, setIsOpen] = useState(false)
  const [isCollapsed, setIsCollapsed] = useState(false)
  const toggleCollapsed = () => setIsCollapsed((c) => !c)
  return (
    <SidebarContext.Provider value={{ isOpen, setIsOpen, isCollapsed, toggleCollapsed }}>
      {children}
    </SidebarContext.Provider>
  )
}

export function useSidebar() {
  const ctx = useContext(SidebarContext)
  if (!ctx) throw new Error('useSidebar must be used within SidebarProvider')
  return ctx
}

export function SidebarTrigger({ className }: { className?: string }) {
  const { isOpen, setIsOpen } = useSidebar()
  return (
    <Button
      variant="ghost"
      size="icon"
      onClick={() => setIsOpen(!isOpen)}
      className={cn('h-10 w-10 shrink-0 bg-background', className)}
      aria-label={isOpen ? 'Close menu' : 'Open menu'}
    >
      {isOpen ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
    </Button>
  )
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
