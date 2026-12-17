'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { passwordProblems } from '@/lib/password'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

/**
 * Password reset by a code typed in the app (Elston, 14 Dec), so it works inside
 * the iPhone Home Screen app where an emailed link would open Safari instead.
 * The email template should include {{ .Token }}; a link in it still works too.
 */
export default function ForgotPasswordPage() {
  const router = useRouter()
  const [stage, setStage] = useState<'email' | 'code'>('email')
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  const problems = passwordProblems(password)

  async function sendCode(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setLoading(true)
    const { error } = await createClient().auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/auth/callback?next=/reset-password`,
    })
    setLoading(false)
    // Same message whether or not the email has an account, so this page can't be used to look people up.
    if (error && !/not found|user/i.test(error.message)) return setError("Couldn't send the code. Try again in a minute.")
    setStage('code')
  }

  async function reset(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    if (problems.length > 0) return setError(`Your new password needs ${problems.join(', ')}.`)
    if (password !== confirm) return setError("The two passwords don't match.")
    setLoading(true)
    const supabase = createClient()
    const { data, error } = await supabase.auth.verifyOtp({ email: email.trim(), token: code.trim(), type: 'recovery' })
    if (error || !data.user) {
      setLoading(false)
      return setError("That code didn't work or has expired. Check the latest email, or send a new code.")
    }
    const { error: updateError } = await supabase.auth.updateUser({ password })
    if (updateError) {
      setLoading(false)
      return setError(
        /different|same/i.test(updateError.message)
          ? 'Choose a password you haven’t used here before.'
          : "Couldn't save the new password. Try again."
      )
    }
    const { data: staff } = await supabase.from('users').select('id').eq('id', data.user.id).maybeSingle()
    router.push(staff ? '/' : '/family')
    router.refresh()
  }

  return (
    <div className="min-h-screen bg-fp-page px-5 py-10">
      <div className="mx-auto max-w-sm space-y-6">
        <div>
          <p className="font-display text-xl text-fp-red">Football Plus</p>
          <h1 className="mt-1 font-display text-4xl text-fp-ink">Reset your password</h1>
          <p className="mt-2 text-[15px] text-fp-ink-2">
            {stage === 'email'
              ? "We'll email you a 6-digit code."
              : `If ${email} has a login, a code is on its way. Type it below with your new password.`}
          </p>
        </div>

        {error && (
          <p className="rounded-xl bg-status-absent-bg px-3 py-2 text-sm font-semibold text-status-absent">{error}</p>
        )}

        {stage === 'email' ? (
          <form onSubmit={sendCode} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="email">Email</Label>
              <Input id="email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
            </div>
            <Button type="submit" size="lg" className="w-full" disabled={loading}>
              {loading ? 'Sending…' : 'Send code'}
            </Button>
          </form>
        ) : (
          <form onSubmit={reset} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="code">Code from the email</Label>
              <Input
                id="code"
                inputMode="numeric"
                autoComplete="one-time-code"
                placeholder="123456"
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                className="h-14 text-center text-2xl tracking-[0.4em]"
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="password">New password</Label>
              <Input
                id="password"
                type="password"
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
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
                autoComplete="new-password"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                required
              />
            </div>
            <Button type="submit" size="lg" className="w-full" disabled={loading || code.length < 6}>
              {loading ? 'Saving…' : 'Save new password'}
            </Button>
            <button
              type="button"
              className="h-11 w-full text-sm font-semibold text-fp-red-dark"
              onClick={() => {
                setStage('email')
                setCode('')
              }}
            >
              Send a new code
            </button>
          </form>
        )}

        <p className="text-center text-sm text-fp-ink-2">
          <Link href="/login" className="font-semibold text-fp-red-dark">
            Back to sign in
          </Link>
        </p>
      </div>
    </div>
  )
}
