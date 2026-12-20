import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { ChevronLeft } from 'lucide-react'
import { getCurrentUser } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { untyped } from '@/lib/checkin/db'
import { StoryEditor } from '@/components/stories/StoryEditor'
import { StoryBody } from '@/components/stories/StoryReader'
import type { StoryFull, StoryToRead } from '@/lib/stories'

export const dynamic = 'force-dynamic'

/** Admin: change a story. Everyone else (and ?preview=1): see it the way families do. */
export default async function StoryPage({ params, searchParams }: { params: { id: string }; searchParams: { preview?: string } }) {
  const user = await getCurrentUser()
  if (!user) redirect('/login')
  if (user.role === 'board') redirect('/reporting/monthly')
  const db = untyped(createClient())
  const isAdmin = user.role === 'admin'
  const preview = !isAdmin || searchParams.preview === '1'

  const back = (
    <Link href={preview && isAdmin ? `/stories/${params.id}` : '/stories'} className="inline-flex items-center gap-1 text-sm font-semibold text-fp-ink-2">
      <ChevronLeft className="h-4 w-4" /> {preview && isAdmin ? 'Back to editing' : 'Stories'}
    </Link>
  )

  if (preview) {
    const { data } = await db.rpc('story_to_read', { p_story_id: params.id })
    const story = ((data || []) as StoryToRead[])[0]
    if (!story) notFound()
    return (
      <div className="mx-auto max-w-md space-y-4">
        {back}
        <StoryBody story={story} />
        {story.question && story.choices && (
          <div className="rounded-card bg-card p-4">
            <p className="text-xs font-bold uppercase tracking-wide text-fp-ink-3">Quick question{story.points ? ` · ${story.points} points` : ''}</p>
            <p className="mt-1 text-[17px] font-semibold text-fp-ink">{story.question}</p>
            <ul className="mt-2 list-disc pl-5 text-[15px] text-fp-ink-2">
              {story.choices.map((c, i) => (
                <li key={i}>{c}</li>
              ))}
            </ul>
          </div>
        )}
      </div>
    )
  }

  const [{ data: row }, { data: tagRows }, { count }] = await Promise.all([
    db.from('value_stories').select('id, title, value_tag, body, image_url, video_url, talk_about, question, choices, correct_index, status').eq('id', params.id).maybeSingle(),
    db.from('value_stories').select('value_tag'),
    db.from('story_reads').select('id', { count: 'exact', head: true }).eq('story_id', params.id).not('answered_at', 'is', null),
  ])
  if (!row) notFound()
  const story = row as StoryFull
  const tags = Array.from(new Set(((tagRows || []) as { value_tag: string | null }[]).map((r) => r.value_tag).filter((t): t is string => !!t))).sort()
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      {back}
      <h1 className="font-display text-4xl text-fp-ink md:text-5xl">{story.title}</h1>
      <StoryEditor key={story.id} story={story} tags={tags} answered={(count || 0) > 0} />
    </div>
  )
}
