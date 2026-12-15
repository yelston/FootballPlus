import { cn } from '@/lib/utils'

export type AttendanceStatus = 'present' | 'late' | 'excused' | 'absent' | 'pending'

const styles: Record<AttendanceStatus, string> = {
  present: 'bg-status-present-bg text-status-present',
  late: 'bg-status-late-bg text-status-late',
  excused: 'bg-status-excused-bg text-status-excused',
  absent: 'bg-status-absent-bg text-status-absent',
  pending: 'bg-secondary text-fp-ink-2',
}

const labels: Record<AttendanceStatus, string> = {
  present: 'Present',
  late: 'Late',
  excused: 'Excused',
  absent: 'Absent',
  pending: 'Not in yet',
}

interface StatusChipProps {
  status: AttendanceStatus
  label?: string
  className?: string
}

/** Small coloured pill for attendance and check-in states. Colour is never the only signal: it always carries a word. */
export function StatusChip({ status, label, className }: StatusChipProps) {
  return (
    <span
      className={cn(
        'inline-flex h-7 items-center rounded-full px-3 text-xs font-semibold',
        styles[status],
        className
      )}
    >
      {label ?? labels[status]}
    </span>
  )
}
