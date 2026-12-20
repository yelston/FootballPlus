import { Crown, HeartHandshake, Medal, Flag } from 'lucide-react'
import type { Badge } from '@/lib/leadership'

function icon(key: string) {
  if (key.includes('captain')) return Crown
  if (key.includes('buddy')) return HeartHandshake
  if (key.includes('referee') || key.includes('organiser')) return Flag
  return Medal
}

/** Every leadership role a player has held, as badges. Current roles are gold. */
export function BadgeList({ badges, dark = false }: { badges: Badge[]; dark?: boolean }) {
  return (
    <ul className="grid grid-cols-3 gap-2">
      {badges.map((b) => {
        const Icon = icon(b.role_key)
        return (
          <li
            key={b.role_key}
            title={b.description || undefined}
            className={`flex flex-col items-center rounded-xl px-2 py-3 text-center ${b.current ? 'bg-[#FFF4D6]' : dark ? 'bg-white/10' : 'bg-[#F4F4F2]'}`}
          >
            <span className={`flex h-11 w-11 items-center justify-center rounded-full ${b.current ? 'bg-[#FFC93C] text-fp-ink' : 'bg-fp-ink text-white'}`}>
              <Icon className="h-5 w-5" />
            </span>
            <span className={`mt-1.5 text-[13px] font-bold leading-tight ${dark && !b.current ? 'text-white' : 'text-fp-ink'}`}>{b.label}</span>
            <span className={`text-[11px] ${dark && !b.current ? 'text-white/70' : 'text-fp-ink-2'}`}>
              {b.current ? 'Now' : b.times > 1 ? `${b.times} times` : 'Done'}
            </span>
          </li>
        )
      })}
    </ul>
  )
}
