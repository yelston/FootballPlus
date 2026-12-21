import { Sidebar } from '@/components/layout/Sidebar'
import { BoardTopBar, PhoneTabBar } from '@/components/layout/PhoneNav'
import { SidebarProvider, SidebarAwareMain } from '@/components/layout/SidebarContext'
import { ToastProvider } from '@/components/ui/toast'
import { getCurrentUser } from '@/lib/auth'
import type { Viewport } from 'next'
import { redirect } from 'next/navigation'
import { headers } from 'next/headers'
import { createClient } from '@/lib/supabase/server'

// Lets the phone tab bar reach the bottom edge and pad itself above the iPhone home bar.
export const viewport: Viewport = { themeColor: '#111111', viewportFit: 'cover' }

export default async function ProtectedLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const user = await getCurrentUser()

  // Middleware already handles auth redirects, but we need to ensure user exists
  // If user is null here, it means auth user exists but no user record in DB
  // Redirect with a flag to break potential redirect loops
  if (!user) {
    // Signed in but not staff: a family login. Send them to the family app.
    const {
      data: { user: authUser },
    } = await createClient().auth.getUser()
    redirect(authUser ? '/family' : '/login?invalid_session=1')
  }

  // Board accounts see totals only (Elston, 19 Dec): the monthly report and their profile.
  if (user.role === 'board') {
    const path = headers().get('x-fp-path') || ''
    if (!path.startsWith('/reporting/monthly') && !path.startsWith('/profile')) redirect('/reporting/monthly')
  }

  const isBoard = user.role === 'board'

  return (
    <ToastProvider>
      <SidebarProvider showCounts={!isBoard}>
        <div className="flex min-h-screen bg-fp-page">
          <Sidebar userRole={user.role} />
          <SidebarAwareMain>
            {isBoard && <BoardTopBar />}
            <div className="mx-auto max-w-[1200px] pb-[calc(5.5rem+env(safe-area-inset-bottom))] pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] pt-4 lg:px-10 lg:py-8 print:pb-0">
              {children}
            </div>
          </SidebarAwareMain>
          {!isBoard && <PhoneTabBar userRole={user.role} />}
        </div>
      </SidebarProvider>
    </ToastProvider>
  )
}
