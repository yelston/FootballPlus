'use client'

import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { forgetThisPhone } from '@/lib/push'

/** Sign out, and stop reminders on this phone for the account that is leaving. */
export function useSignOut() {
  const router = useRouter()
  return async () => {
    const supabase = createClient()
    await forgetThisPhone((fn, args) => supabase.rpc(fn as never, args as never))
    await supabase.auth.signOut()
    router.push('/login')
    router.refresh()
  }
}
