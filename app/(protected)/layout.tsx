import { Sidebar } from '@/components/layout/Sidebar'
import { SidebarProvider, SidebarTrigger, SidebarAwareMain } from '@/components/layout/SidebarContext'
import { ToastProvider } from '@/components/ui/toast'
import { getCurrentUser } from '@/lib/auth'
import { redirect } from 'next/navigation'
import { headers } from 'next/headers'
import { createClient } from '@/lib/supabase/server'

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

  return (
    <ToastProvider>
      <SidebarProvider>
        <div className="flex min-h-screen bg-fp-page">
          <Sidebar userRole={user.role} />
          <SidebarAwareMain>
            <div className="sticky top-0 z-30 flex h-14 items-center gap-2 bg-fp-ink px-2 text-white lg:hidden print:hidden">
              <SidebarTrigger className="bg-transparent text-white hover:bg-white/10 hover:text-white" />
              <span className="font-display text-xl">Football Plus</span>
            </div>
            <div className="mx-auto max-w-[1200px] p-4 pt-4 lg:px-10 lg:py-8">{children}</div>
          </SidebarAwareMain>
        </div>
      </SidebarProvider>
    </ToastProvider>
  )
}
