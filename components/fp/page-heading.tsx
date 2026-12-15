import { cn } from '@/lib/utils'

interface PageHeadingProps {
  title: string
  subtitle?: string
  action?: React.ReactNode
  className?: string
}

/** Page title in the display face, with an optional subtitle and action. */
export function PageHeading({ title, subtitle, action, className }: PageHeadingProps) {
  return (
    <div className={cn('flex items-end justify-between gap-4', className)}>
      <div className="min-w-0">
        <h1 className="font-display text-4xl text-fp-ink md:text-5xl">{title}</h1>
        {subtitle && <p className="mt-1.5 text-[15px] leading-snug text-fp-ink-2">{subtitle}</p>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  )
}
