import { cn } from '@/lib/utils'

interface StatTileProps {
  label: string
  value: string | number
  hint?: string
  tone?: 'default' | 'brand' | 'dark'
  className?: string
}

/** A single number with a label, for dashboards and player progress. */
export function StatTile({ label, value, hint, tone = 'default', className }: StatTileProps) {
  return (
    <div
      className={cn(
        'rounded-card p-4',
        tone === 'default' && 'bg-card text-fp-ink',
        tone === 'brand' && 'bg-fp-red text-white',
        tone === 'dark' && 'bg-fp-ink text-white',
        className
      )}
    >
      <p className={cn('text-sm font-semibold', tone === 'default' ? 'text-fp-ink-2' : 'text-white/80')}>
        {label}
      </p>
      <p className="mt-1 font-display text-4xl">{value}</p>
      {hint && (
        <p className={cn('mt-1 text-xs', tone === 'default' ? 'text-fp-ink-3' : 'text-white/80')}>{hint}</p>
      )}
    </div>
  )
}
