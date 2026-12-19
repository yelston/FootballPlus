'use client'

import { Printer } from 'lucide-react'

export function PrintButton() {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="flex h-11 items-center gap-1.5 rounded-xl bg-fp-ink px-4 text-sm font-semibold text-white"
    >
      <Printer className="h-4 w-4" /> Print or save PDF
    </button>
  )
}
