'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Bell, ChevronRight, X } from 'lucide-react'
import { currentSubscription, pushSupport } from '@/lib/push'

const DISMISS_KEY = 'fp-reminders-prompt-dismissed'

/** A small nudge on the home page until reminders are on for this phone (or the person hides it). */
export function RemindersPrompt({ href }: { href: string }) {
  const [show, setShow] = useState(false)

  useEffect(() => {
    let alive = true
    const s = pushSupport()
    if (s !== 'ok' && s !== 'ios-install') return
    if (localStorage.getItem(DISMISS_KEY)) return
    currentSubscription()
      .catch(() => null)
      .then((sub) => {
        if (alive && !sub) setShow(true)
      })
    return () => {
      alive = false
    }
  }, [])

  if (!show) return null
  return (
    <div className="flex items-center rounded-card bg-card">
      <Link href={href} className="flex min-h-[64px] min-w-0 flex-1 items-center gap-3 py-3 pl-4">
        <Bell className="h-5 w-5 shrink-0 text-primary" />
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-semibold text-fp-ink">Get reminders on this phone</span>
          <span className="block text-sm text-fp-ink-2">Training, matches and rewards</span>
        </span>
        <ChevronRight className="h-4 w-4 text-fp-ink-3" />
      </Link>
      <button
        type="button"
        aria-label="Hide"
        onClick={() => {
          localStorage.setItem(DISMISS_KEY, '1')
          setShow(false)
        }}
        className="flex h-[64px] w-12 shrink-0 items-center justify-center text-fp-ink-3"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  )
}
