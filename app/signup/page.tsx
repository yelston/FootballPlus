'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { passwordProblems } from '@/lib/password'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { GoogleButton } from '@/components/auth/GoogleButton'

export default function FamilySignupPage() {
  const router = useRouter()
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [code, setCode] = useState('')
  const [stage, setStage] = useState<'form' | 'verify'>('form')
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  const [teamCode, setTeamCode] = useState('')
  useEffect(() => {
    // Coaches share links like /signup?code=K7M2QX; carry the code to the join step.
    const c = new URLSearchParams(window.location.search).get('code')
    if (c) setTeamCode(c.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))
  }, [])
  const joinPath = teamCode ? `/join?code=${teamCode}` : '/join'

  const problems = passwordProblems(password)

  async function signUp(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    if (problems.length > 0) return setError(`Your password needs ${problems.join(', ')}.`)
    if (password !== confirm) return setError("The two passwords don't match.")
    setLoading(true)
    const { data, error } = await createClient().auth.signUp({
      email: email.trim(),
      password,
      options: {
        data: { display_name: name.trim() },
        emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(joinPath)}`,
      },
    })
    setLoading(false)
    if (error) return setError(error.message)
    if (data.session) {
      router.push(joinPath)
      router.refresh()
      return
    }
    setStage('verify')
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setLoading(true)
    const { error } = await createClient().auth.verifyOtp({ email: email.trim(), token: code.trim(), type: 'signup' })
    setLoading(false)
    if (error) return setError("That code didn't work. Check the latest email and try again.")
    router.push(joinPath)
    router.refresh()
  }

  return (
    <div className="min-h-screen bg-fp-page px-5 py-10">
      <div className="mx-auto max-w-sm space-y-6">
        <div>
          <p className="font-display text-xl text-fp-red">Football Plus</p>
          <h1 className="mt-1 font-display text-4xl text-fp-ink">
            {stage === 'form' ? 'Create your family login' : 'Check your email'}
          </h1>
          <p className="mt-2 text-[15px] text-fp-ink-2">
            {stage === 'form'
              ? 'One login for your whole family. You’ll add your child with the team code from your coach next.'
              : `We sent a 6-digit code to ${email}. Type it below.`}
          </p>
        </div>

        {error && (
          <p className="rounded-xl bg-status-absent-bg px-3 py-2 text-sm font-semibold text-status-absent">{error}</p>
        )}

        {stage === 'form' ? (
          <>
            <GoogleButton next={joinPath} label="Sign up with Google" />
            <div className="flex items-center gap-3 text-xs text-fp-ink-3">
              <span className="h-px flex-1 bg-fp-line" /> or use email <span className="h-px flex-1 bg-fp-line" />
            </div>
            <form onSubmit={signUp} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="name">Your name</Label>
                <Input id="name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" required />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="email">Email</Label>
                <Input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="password">Password</Label>
                <Input
                  id="password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="new-password"
                  required
                />
                <p className="text-xs text-fp-ink-3">
                  {password && problems.length > 0
                    ? `Still needs ${problems.join(', ')}.`
                    : 'At least 8 characters, with letters, numbers and a symbol.'}
                </p>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="confirm">Type it again</Label>
                <Input
                  id="confirm"
                  type="password"
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                  autoComplete="new-password"
                  required
                />
              </div>
              <Button type="submit" size="lg" className="w-full" disabled={loading}>
                {loading ? 'Creating…' : 'Create login'}
              </Button>
            </form>
          </>
        ) : (
          <form onSubmit={verify} className="space-y-4">
            <Input
              inputMode="numeric"
              autoComplete="one-time-code"
              placeholder="123456"
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              className="h-14 text-center text-2xl tracking-[0.4em]"
              required
            />
            <Button type="submit" size="lg" className="w-full" disabled={loading || code.length < 6}>
              {loading ? 'Checking…' : 'Confirm'}
            </Button>
          </form>
        )}

        <p className="text-center text-sm text-fp-ink-2">
          Already have a login?{' '}
          <Link href="/login" className="font-semibold text-fp-red-dark">
            Sign in
          </Link>
        </p>
      </div>
    </div>
  )
}
