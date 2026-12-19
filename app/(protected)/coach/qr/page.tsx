import { redirect } from 'next/navigation'
import { getCurrentUser } from '@/lib/auth'
import { todayColour, todayLabel } from '@/lib/checkin/colour'
import { FullScreenQr } from '@/components/coach/FullScreenQr'

export const dynamic = 'force-dynamic'

export default async function CoachQrPage() {
  const user = await getCurrentUser()
  if (!user) redirect('/login')
  return <FullScreenQr colour={todayColour()} dateLabel={todayLabel()} />
}
