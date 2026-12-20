import Link from 'next/link'
import { redirect } from 'next/navigation'
import { ChevronRight, Plus } from 'lucide-react'
import { getCurrentUser } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { untyped } from '@/lib/checkin/db'
import type { StoryOverview } from '@/lib/stories'

export const dynamic = 'force-dynamic'

const STATUS: Record<StoryOverview['status'], string> = { draft: 'Draft', published: 'Published', archived: 'Archived' }

/** Education (045): short stories tied to FP's values. Admins write them; staff can read them. */
export default async function StoriesPage() {
  const user = await getCurrentUser()
  if (!user) redirect('/login')
  if (user.role === 'board') redirect('/reporting/monthly')
  const { data, error } = await untyped(createClient()).rpc('stories_overview')
  if (error) {
    return (
      <div className="mx-auto max-w-xl rounded-card bg-card p-5">
        <p className="font-display text-2xl text-fp-ink">Stories not set up</p>
        <p className="mt-1 text-sm text-fp-ink-2">Run database update 045 first.</p>
      </div>
    )
  }
  const stories = (data || []) as StoryOverview[]
  const isAdmin = user.role === 'admin'
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div>
        <h1 className="font-display text-4xl text-fp-ink md:text-5xl">Stories</h1>
        <p className="mt-1 text-[15px] text-fp-ink-2">
          Short stories about FP&apos;s values. Families read them together at home and answer one quick question for superhero points.
        </p>
      </div>
      {isAdmin && (
        <Link href="/stories/new" className="flex h-12 w-full items-center justify-center gap-1.5 rounded-xl bg-primary text-base font-bold text-white">
          <Plus className="h-5 w-5" /> New story
        </Link>
      )}
      {stories.length === 0 ? (
        <p className="rounded-card bg-card px-4 py-4 text-sm text-fp-ink-2">No stories yet.{isAdmin ? ' Write the first one.' : ''}</p>
      ) : (
        <ul className="divide-y divide-fp-line overflow-hidden rounded-card bg-card">
          {stories.map((s) => (
            <li key={s.id}>
              <Link href={`/stories/${s.id}${isAdmin ? '' : '?preview=1'}`} className="flex min-h-[64px] items-center gap-3 px-4 py-3">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-semibold text-fp-ink">{s.title}</span>
                  <span className="block truncate text-sm text-fp-ink-2">
                    {[s.value_tag, STATUS[s.status], s.status !== 'draft' ? `${s.readers} read${s.has_question ? `, ${s.answered} answered` : ''}` : null]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </span>
                <ChevronRight className="h-4 w-4 text-fp-ink-3" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
