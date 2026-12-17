'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import Image from 'next/image'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card'
import type { Database } from '@/types/database'
import { GoogleButton } from '@/components/auth/GoogleButton'

type UserRow = Database['public']['Tables']['users']['Row']

export default function LoginPage() {
  const router = useRouter()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  // Clear invalid session if redirected here with invalid_session param
  useEffect(() => {
    const searchParams = new URLSearchParams(window.location.search)
    const invalidSession = searchParams.get('invalid_session')
    if (invalidSession === '1') {
      const supabase = createClient()
      supabase.auth.signOut()
      // Remove the query param from URL
      router.replace('/login')
    }
  }, [router])

  // Handle invite links that arrive with tokens in the URL hash
  useEffect(() => {
    const hash = window.location.hash
    if (!hash || !hash.includes('access_token=')) return

    const acceptInviteFromHash = async () => {
      const supabase = createClient()
      const params = new URLSearchParams(hash.replace(/^#/, ''))
      const accessToken = params.get('access_token')
      const refreshToken = params.get('refresh_token')
      if (!accessToken || !refreshToken) {
        setError('Invalid invite link. Please request a new invite.')
        return
      }

      const { error } = await supabase.auth.setSession({
        access_token: accessToken,
        refresh_token: refreshToken,
      })
      if (error) {
        setError(error.message)
        return
      }

      router.replace('/reset-password')
      router.refresh()
    }

    acceptInviteFromHash()
  }, [router])

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setLoading(true)

    const supabase = createClient()
    const { data: authData, error: authError } = await supabase.auth.signInWithPassword({
      email,
      password,
    })

    if (authError) {
      setError(authError.message)
      setLoading(false)
      return
    }

    if (!authData.user) {
      setError('Login failed. Please try again.')
      setLoading(false)
      return
    }

    // Staff have a users row; anyone else is a family login.
    const { data: userRecord } = (await supabase
      .from('users')
      .select('id')
      .eq('id', authData.user.id)
      .maybeSingle()) as { data: Pick<UserRow, 'id'> | null }

    const next = new URLSearchParams(window.location.search).get('next')
    const safeNext = next && next.startsWith('/') && !next.startsWith('//') ? next : null

    if (!userRecord) {
      router.push(safeNext || '/family')
      router.refresh()
      return
    }

    router.push(safeNext || '/')
    router.refresh()
  }

  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <Card className="w-full max-w-md">
        <CardHeader className="space-y-4">
          <div className="flex justify-center">
            <Image
              src="/images/logo/FP Logo.png"
              alt="Football Plus Logo"
              width={200}
              height={200}
              className="h-auto w-full max-w-[200px] object-contain"
              priority
            />
          </div>
          <CardDescription className="text-center">Sign in to your account</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleLogin} className="space-y-4">
            {error && (
              <div className="rounded-md bg-destructive/15 p-3 text-sm text-destructive">
                {error}
              </div>
            )}
            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                disabled={loading}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="password">Password</Label>
              <Input
                id="password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                disabled={loading}
              />
            </div>
            <Button type="submit" className="w-full" disabled={loading}>
              {loading ? 'Signing in...' : 'Sign in'}
            </Button>
            <div className="text-center">
              <Link
                href="/forgot-password"
                className="text-sm text-primary hover:underline"
              >
                Forgot password?
              </Link>
            </div>
          </form>
          <div className="my-4 flex items-center gap-3 text-xs text-muted-foreground">
            <span className="h-px flex-1 bg-border" /> or <span className="h-px flex-1 bg-border" />
          </div>
          <GoogleButton />
          <div className="mt-4 text-center text-sm text-muted-foreground">
            New family?{' '}
            <Link href="/signup" className="font-semibold text-primary hover:underline">
              Create an account with your team code
            </Link>
            <p className="mt-1 text-xs">Staff accounts are set up by an administrator.</p>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
