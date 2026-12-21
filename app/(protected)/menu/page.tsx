import { redirect } from 'next/navigation'
import { getCurrentUser } from '@/lib/auth'
import { MenuPage } from '@/components/layout/MenuPage'

export default async function MenuRoute() {
  const user = await getCurrentUser()
  if (!user) redirect('/login')
  return <MenuPage userRole={user.role} />
}
