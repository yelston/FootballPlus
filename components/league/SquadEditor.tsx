'use client'

import { Plus, X } from 'lucide-react'

export interface SquadRow {
  first_name: string
  last_initial: string
  birth_year: string
}

export const emptyRow = (): SquadRow => ({ first_name: '', last_initial: '', birth_year: '' })

const input =
  'h-11 w-full rounded-xl border border-[#DADADA] bg-white px-3 text-base text-fp-ink outline-none focus:border-fp-ink'

/** Squad list as the brief asks: first name, last initial, year of birth. Nothing more. */
export function SquadEditor({ rows, onChange }: { rows: SquadRow[]; onChange: (rows: SquadRow[]) => void }) {
  const set = (i: number, patch: Partial<SquadRow>) => onChange(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)))
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-[1fr_64px_84px_36px] gap-2 px-1 text-xs font-semibold text-fp-ink-3">
        <span>First name</span>
        <span>Last initial</span>
        <span>Year born</span>
        <span />
      </div>
      {rows.map((r, i) => (
        <div key={i} className="grid grid-cols-[1fr_64px_84px_36px] items-center gap-2">
          <input
            aria-label={`Player ${i + 1} first name`}
            value={r.first_name}
            onChange={(e) => set(i, { first_name: e.target.value })}
            maxLength={60}
            className={input}
          />
          <input
            aria-label={`Player ${i + 1} last initial`}
            value={r.last_initial}
            onChange={(e) => set(i, { last_initial: e.target.value.replace(/[^a-z]/gi, '').slice(0, 1).toUpperCase() })}
            className={`${input} text-center`}
          />
          <input
            aria-label={`Player ${i + 1} year born`}
            inputMode="numeric"
            value={r.birth_year}
            onChange={(e) => set(i, { birth_year: e.target.value.replace(/\D/g, '').slice(0, 4) })}
            placeholder="2016"
            className={`${input} text-center`}
          />
          <button
            type="button"
            aria-label={`Remove player ${i + 1}`}
            onClick={() => onChange(rows.length > 1 ? rows.filter((_, j) => j !== i) : [emptyRow()])}
            className="flex h-9 w-9 items-center justify-center rounded-full text-fp-ink-3 hover:bg-[#F4F4F2]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      ))}
      {rows.length < 25 && (
        <button
          type="button"
          onClick={() => onChange([...rows, emptyRow()])}
          className="flex h-11 items-center gap-1.5 rounded-xl px-2 text-sm font-semibold text-fp-red-dark"
        >
          <Plus className="h-4 w-4" /> Add a player
        </button>
      )}
    </div>
  )
}

/** Rows ready to send, or a message saying what's missing. */
export function squadPayload(rows: SquadRow[]): { players: object[]; problem: string | null } {
  const filled = rows.filter((r) => r.first_name.trim() || r.last_initial || r.birth_year)
  const year = new Date().getFullYear()
  for (const [i, r] of filled.entries()) {
    const y = Number(r.birth_year)
    if (!r.first_name.trim() || !r.last_initial || !r.birth_year)
      return { players: [], problem: `Player ${i + 1} needs a first name, last initial and year born.` }
    if (y < year - 20 || y > year) return { players: [], problem: `Check the year born for ${r.first_name.trim()}.` }
  }
  return {
    players: filled.map((r) => ({ first_name: r.first_name.trim(), last_initial: r.last_initial, birth_year: Number(r.birth_year) })),
    problem: null,
  }
}
