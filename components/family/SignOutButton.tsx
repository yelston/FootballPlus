'use client'

import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { forgetThisPhone } from '@/lib/push'

export function SignOutButton() {
  const router = useRouter()
  return (
    <button
      type="button"
      className="h-11 px-2 text-sm font-semibold text-white/90 hover:text-white"
      onClick={async () => {
        const supabase = createClient()
        await forgetThisPhone((fn, args) => supabase.rpc(fn as never, args as never))
        await supabase.auth.signOut()
        router.push('/login')
        router.refresh()
      }}
    >
      Sign out
    </button>
  )
}
