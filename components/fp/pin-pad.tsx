'use client'

import { useState } from 'react'
import { Delete } from 'lucide-react'
import { cn } from '@/lib/utils'

interface PinPadProps {
  /** 4 or 6 digits, the family's choice. */
  length: 4 | 6
  onComplete: (pin: string) => void
  error?: string
  disabled?: boolean
}

const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'] as const

/**
 * Number pad for the Parent mode PIN. It only collects digits: the PIN is
 * checked on the server by verify_parent_pin(), never in the browser.
 */
export function PinPad({ length, onComplete, error, disabled }: PinPadProps) {
  const [pin, setPin] = useState('')

  const press = (key: string) => {
    if (disabled) return
    if (key === 'del') {
      setPin((p) => p.slice(0, -1))
      return
    }
    if (!key || pin.length >= length) return
    const next = pin + key
    setPin(next)
    if (next.length === length) {
      onComplete(next)
      setPin('')
    }
  }

  return (
    <div className="flex flex-col items-center">
      <div className="flex gap-3" aria-label={`${pin.length} of ${length} digits entered`} role="status">
        {Array.from({ length }).map((_, i) => (
          <span
            key={i}
            className={cn(
              'h-4 w-4 rounded-full border-2',
              i < pin.length ? 'border-fp-ink bg-fp-ink' : 'border-fp-ink-3'
            )}
          />
        ))}
      </div>
      <p className="mt-3 min-h-[20px] text-sm font-semibold text-status-absent" aria-live="polite">
        {error}
      </p>
      <div className="mt-4 grid w-full max-w-[300px] grid-cols-3 gap-3">
        {keys.map((key, i) =>
          key === '' ? (
            <span key={i} />
          ) : (
            <button
              key={i}
              type="button"
              disabled={disabled}
              onClick={() => press(key)}
              aria-label={key === 'del' ? 'Delete last digit' : key}
              className="flex h-16 items-center justify-center rounded-card bg-card text-2xl font-semibold text-fp-ink active:bg-secondary disabled:opacity-50"
            >
              {key === 'del' ? <Delete className="h-6 w-6" aria-hidden="true" /> : key}
            </button>
          )
        )}
      </div>
    </div>
  )
}
