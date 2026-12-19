import { requireAdmin } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { UsersList } from '@/components/users/UsersList'
import { RolePermissionsButton } from '@/components/users/RolePermissionsModal'
import type { Database } from '@/types/database'

type UserRow = Database['public']['Tables']['users']['Row']

export default async function FPTeamPage() {
  await requireAdmin()

  const supabase = createClient()
  const { data: users, error } = await supabase
    .from('users')
    .select('*')
    .order('createdAt', { ascending: false })
    .returns<UserRow[]>()

  if (error) {
    console.error('Error fetching users:', error)
  }

  return (
    <div className="space-y-4 sm:space-y-6">
      <div className="flex flex-col gap-1 sm:gap-2">
        <div className="flex items-center justify-between gap-4">
          <h1 className="font-display text-4xl text-fp-ink md:text-[44px]">FP Team</h1>
          <RolePermissionsButton />
        </div>
        <p className="text-sm text-muted-foreground sm:text-base">
          Manage academy staff and volunteers
        </p>
      </div>

      <UsersList initialUsers={users || []} />
    </div>
  )
}
