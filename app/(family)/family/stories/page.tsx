import Link from 'next/link'
import { ChevronLeft, ChevronRight, CheckCircle2, BookHeart } from 'lucide-react'
import { createClient } from '@/lib/supabase/server'
import { untyped } from '@/lib/checkin/db'
import { groupFamilyStories, type FamilyStoryRow } from '@/lib/stories'

/** All published value stories, newest first, with each child's progress (045). */
export default async function FamilyStoriesPage() {
  const { data } = await untyped(createClient()).rpc('family_stories')
  const stories = groupFamilyStories((data || []) as FamilyStoryRow[])
  const many = new Set(((data || []) as FamilyStoryRow[]).map((r) => r.player_id)).size > 1
  return (
    <div className="space-y-4">
      <Link href="/family" className="inline-flex items-center gap-1 text-sm font-semibold text-fp-ink-2">
        <ChevronLeft className="h-4 w-4" /> Home
      </Link>
      <div>
        <h1 className="font-display text-4xl text-fp-ink">Stories</h1>
        <p className="mt-1 text-[15px] text-fp-ink-2">Short stories about what FootballPlus stands for. Read one together and answer the question for superhero points.</p>
      </div>
      {stories.length === 0 ? (
        <p className="rounded-card bg-card px-4 py-4 text-sm text-fp-ink-2">No stories yet. Check back soon.</p>
      ) : (
        <ul className="divide-y divide-fp-line overflow-hidden rounded-card bg-card">
          {stories.map((s) => {
            const all = s.kids.every((k) => k.done)
            return (
              <li key={s.story_id}>
                <Link href={`/family/stories/${s.story_id}`} className="flex min-h-[64px] items-center gap-3 px-4 py-3">
                  {all ? <CheckCircle2 className="h-5 w-5 shrink-0 text-[#1E9E5A]" /> : <BookHeart className="h-5 w-5 shrink-0 text-primary" />}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-semibold text-fp-ink">{s.title}</span>
                    <span className="block truncate text-sm text-fp-ink-2">
                      {[s.value_tag, all ? 'Read' : many ? `${s.kids.filter((k) => k.done).length} of ${s.kids.length} read` : 'New'].filter(Boolean).join(' · ')}
                    </span>
                  </span>
                  <ChevronRight className="h-4 w-4 text-fp-ink-3" />
                </Link>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
