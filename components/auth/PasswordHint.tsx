import { Check, X } from 'lucide-react'
import { cn } from '@/lib/utils'

const RULES: { label: string; ok: (pw: string) => boolean }[] = [
  { label: '8+ characters', ok: (pw) => pw.length >= 8 },
  { label: 'a letter', ok: (pw) => /[A-Za-z]/.test(pw) },
  { label: 'a number', ok: (pw) => /[0-9]/.test(pw) },
  { label: 'a symbol', ok: (pw) => /[^A-Za-z0-9]/.test(pw) },
]

/** Live password rules: each ticks green as it's met, so a valid password shows all green. */
export function PasswordHint({ password }: { password: string }) {
  const allOk = RULES.every((r) => r.ok(password))
  if (password && allOk) {
    return (
      <p className="flex items-center gap-1 text-xs font-semibold text-status-present">
        <Check className="h-3.5 w-3.5" /> Strong enough
      </p>
    )
  }
  return (
    <ul className="flex flex-wrap gap-x-3 gap-y-1 text-xs" aria-label="Password needs">
      {RULES.map((r) => {
        const ok = !!password && r.ok(password)
        return (
          <li key={r.label} className={cn('flex items-center gap-1', ok ? 'text-status-present' : 'text-fp-ink-3')}>
            {ok ? <Check className="h-3.5 w-3.5" /> : <span className="h-1.5 w-1.5 rounded-full bg-current" />}
            {r.label}
          </li>
        )
      })}
    </ul>
  )
}

/** Under "Type it again": only speaks once they've started typing. */
export function MatchHint({ password, confirm }: { password: string; confirm: string }) {
  if (!confirm) return null
  const match = password === confirm
  return (
    <p className={cn('flex items-center gap-1 text-xs font-semibold', match ? 'text-status-present' : 'text-status-absent')}>
      {match ? <Check className="h-3.5 w-3.5" /> : <X className="h-3.5 w-3.5" />}
      {match ? 'Passwords match' : "Doesn't match yet"}
    </p>
  )
}
