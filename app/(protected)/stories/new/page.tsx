import Link from 'next/link'
import { redirect } from 'next/navigation'
import { ChevronLeft } from 'lucide-react'
import { getCurrentUser } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { untyped } from '@/lib/checkin/db'
import { StoryEditor } from '@/components/stories/StoryEditor'

export const dynamic = 'force-dynamic'

export default async function NewStoryPage() {
  const user = await getCurrentUser()
  if (!user) redirect('/login')
  if (user.role !== 'admin') redirect('/stories')
  const { data } = await untyped(createClient()).from('value_stories').select('value_tag')
  const tags = Array.from(new Set(((data || []) as { value_tag: string | null }[]).map((r) => r.value_tag).filter((t): t is string => !!t))).sort()
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <Link href="/stories" className="inline-flex items-center gap-1 text-sm font-semibold text-fp-ink-2">
        <ChevronLeft className="h-4 w-4" /> Stories
      </Link>
      <h1 className="font-display text-4xl text-fp-ink md:text-5xl">New story</h1>
      <StoryEditor story={null} tags={tags} answered={false} />
    </div>
  )
}
