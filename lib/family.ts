import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { untyped } from '@/lib/checkin/db'

export interface FamilyPlayer {
  player_id: string
  first_name: string
  last_name: string
  preferred_name: string | null
  team_names: string[]
}

export interface FamilyLink {
  link_id: string
  team_name: string
  child_first_name: string
  child_last_name: string
  status: 'pending' | 'confirmed' | 'rejected'
  created_at: string
}

/** Signed-in family context. Families only reach their data through checked functions (migration 023). */
export async function getFamily() {
  const supabase = createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const db = untyped(supabase)
  const [{ data: players }, { data: links }, { data: staff }] = await Promise.all([
    db.rpc('my_players'),
    db.rpc('my_links'),
    db.from('users').select('id').eq('id', user.id).maybeSingle(),
  ])

  return {
    user,
    isStaff: !!staff,
    players: (players || []) as FamilyPlayer[],
    links: (links || []) as FamilyLink[],
  }
}

export function playerName(p: Pick<FamilyPlayer, 'first_name' | 'preferred_name'>) {
  return p.preferred_name || p.first_name
}

export interface ParentModeStatus {
  has_pin: boolean
  unlocked: boolean
  locked_until: string | null
  pin_length: 4 | 6 | null
}

/** No family row yet (brand-new sign-up) counts as unlocked with no PIN. */
export async function getParentMode(): Promise<ParentModeStatus> {
  const { data } = await untyped(createClient()).rpc('parent_mode_status')
  const row = (Array.isArray(data) ? data[0] : data) as ParentModeStatus | undefined
  return row ?? { has_pin: false, unlocked: true, locked_until: null, pin_length: null }
}
