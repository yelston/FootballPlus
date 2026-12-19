import { todayInSingapore, FP_TIME_ZONE } from './time'

/**
 * Today's colour (check-in v2, 19 Dec 2026). The coach's QR and the player's
 * "You're in" screen share a colour that changes every day in Singapore, so a
 * coach can glance at a phone and spot an old screenshot. All pass 4.5:1 with white text.
 */
export const DAY_COLOURS = [
  { name: 'Blue', hex: '#1D4ED8' },
  { name: 'Green', hex: '#15803D' },
  { name: 'Purple', hex: '#7E22CE' },
  { name: 'Orange', hex: '#C2410C' },
  { name: 'Teal', hex: '#0F766E' },
  { name: 'Pink', hex: '#BE185D' },
  { name: 'Indigo', hex: '#4338CA' },
] as const

export type DayColour = (typeof DAY_COLOURS)[number]

export function todayColour(now: Date = new Date()): DayColour {
  const days = Math.floor(Date.parse(`${todayInSingapore(now)}T00:00:00Z`) / 86_400_000)
  return DAY_COLOURS[((days % DAY_COLOURS.length) + DAY_COLOURS.length) % DAY_COLOURS.length]
}

/** "Saturday, 19 Dec" in Singapore time. */
export function todayLabel(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-SG', {
    timeZone: FP_TIME_ZONE,
    weekday: 'long',
    day: 'numeric',
    month: 'short',
  }).format(now)
}
