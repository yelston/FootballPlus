import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ChevronLeft } from 'lucide-react'
import { createClient } from '@/lib/supabase/server'
import { untyped } from '@/lib/checkin/db'
import { StoryBody, StoryReader } from '@/components/stories/StoryReader'
import { groupFamilyStories, type FamilyStoryRow, type StoryToRead } from '@/lib/stories'

/** Read one value story together, then the quick question for each child (045). */
export default async function FamilyStoryPage({ params }: { params: { storyId: string } }) {
  const db = untyped(createClient())
  const [{ data: storyRows }, { data: rows }] = await Promise.all([
    db.rpc('story_to_read', { p_story_id: params.storyId }),
    db.rpc('family_stories'),
  ])
  const story = ((storyRows || []) as StoryToRead[])[0]
  const mine = groupFamilyStories((rows || []) as FamilyStoryRow[]).find((s) => s.story_id === params.storyId)
  if (!story || story.status !== 'published' || !mine) notFound()
  return (
    <div className="space-y-5">
      <Link href="/family/stories" className="inline-flex items-center gap-1 text-sm font-semibold text-fp-ink-2">
        <ChevronLeft className="h-4 w-4" /> Stories
      </Link>
      <StoryBody story={story} />
      <StoryReader story={story} kids={mine.kids} />
    </div>
  )
}
