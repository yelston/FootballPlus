/** How many things are waiting, on a menu link. Nothing at zero. */
export function CountBadge({ count }: { count: number }) {
  if (count <= 0) return null
  return (
    <span className="ml-auto shrink-0 rounded-full bg-primary px-2 py-0.5 text-xs font-bold text-white">
      {count > 99 ? '99+' : count}
      <span className="sr-only"> waiting</span>
    </span>
  )
}
