import { createServerClient, type CookieOptions } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'

export async function middleware(request: NextRequest) {
  // Lets server layouts see the path (used to keep board accounts on their report pages).
  request.headers.set('x-fp-path', request.nextUrl.pathname)
  let response = NextResponse.next({
    request: {
      headers: request.headers,
    },
  })

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        get(name: string) {
          return request.cookies.get(name)?.value
        },
        set(name: string, value: string, options: CookieOptions) {
          request.cookies.set({
            name,
            value,
            ...options,
          })
          response = NextResponse.next({
            request: {
              headers: request.headers,
            },
          })
          response.cookies.set({
            name,
            value,
            ...options,
          })
        },
        remove(name: string, options: CookieOptions) {
          request.cookies.set({
            name,
            value: '',
            ...options,
          })
          response = NextResponse.next({
            request: {
              headers: request.headers,
            },
          })
          response.cookies.set({
            name,
            value: '',
            ...options,
          })
        },
      },
    }
  )

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser()

  const path = request.nextUrl.pathname
  const searchParams = request.nextUrl.searchParams
  
  const isPublicPath =
    path.startsWith('/login') ||
    path.startsWith('/signup') ||
    path.startsWith('/forgot-password') ||
    path.startsWith('/reset-password') ||
    path.startsWith('/auth/callback') ||
    path.startsWith('/cfl/') || // public league sign-up for outside clubs (033)
    path === '/api/push/send' // called by the database to send reminders (044)

  // If there's an auth error or no user, treat as unauthenticated
  const isAuthenticated = user && !authError
  
  // Check for invalid_session param (used to break redirect loops)
  const hasInvalidSessionParam = searchParams.get('invalid_session') === '1'

  // Protect routes that require authentication
  if (!isAuthenticated && !isPublicPath) {
    const loginUrl = new URL('/login', request.url)
    // Family links (a scanned QR, joining a team) come back here after signing in.
    if (path === '/c' || path.startsWith('/c/') || path.startsWith('/join') || path.startsWith('/family') || path.startsWith('/scan')) {
      loginUrl.searchParams.set('next', path + request.nextUrl.search)
    }
    return NextResponse.redirect(loginUrl)
  }

  // Only redirect authenticated users away from login/signup if we're confident
  // Don't redirect if there's any auth error or if invalid_session param is present (to prevent loops)
  if (isAuthenticated && !hasInvalidSessionParam && (path.startsWith('/login') || path.startsWith('/signup'))) {
    const next = searchParams.get('next')
    return NextResponse.redirect(new URL(next && next.startsWith('/') && !next.startsWith('//') ? next : '/', request.url))
  }

  return response
}

export const config = {
  matcher: [
    /*
     * Match all request paths except for the ones starting with:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     * - public folder
     */
    '/((?!_next/static|_next/image|favicon.ico|sw\\.js|manifest\\.webmanifest|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
}
