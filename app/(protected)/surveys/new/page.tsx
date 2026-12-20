import Link from 'next/link'
import { redirect } from 'next/navigation'
import { ChevronLeft } from 'lucide-react'
import { getCurrentUser } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { SurveyBuilder } from '@/components/surveys/SurveyBuilder'

export default async function NewSurveyPage() {
  const user = await getCurrentUser()
  if (!user) redirect('/login')
  if (user.role !== 'admin') redirect('/')
  const { data: teams } = await createClient().from('teams').select('id, name').order('name')
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <Link href="/surveys" className="inline-flex items-center gap-1 text-sm font-semibold text-fp-ink-2">
        <ChevronLeft className="h-4 w-4" /> Surveys
      </Link>
      <h1 className="font-display text-4xl text-fp-ink md:text-5xl">New survey</h1>
      <SurveyBuilder teams={(teams || []) as { id: string; name: string }[]} />
    </div>
  )
}
