'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { Loader2, Plus, X } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { untyped } from '@/lib/checkin/db'
import { useToast } from '@/components/ui/toast'
import type { StoryFull } from '@/lib/stories'

const field = 'h-11 w-full rounded-xl border border-[#DADADA] bg-white px-3 text-base text-fp-ink'
const area = 'w-full rounded-xl border border-[#DADADA] bg-white px-3 py-2 text-base text-fp-ink'
const label = 'block text-[13px] font-semibold text-fp-ink-2'

/** Admin: write or change a value story, with an optional quick question. */
export function StoryEditor({ story, tags, answered }: { story: StoryFull | null; tags: string[]; answered: boolean }) {
  const db = useMemo(() => untyped(createClient()), [])
  const router = useRouter()
  const toast = useToast()
  const [title, setTitle] = useState(story?.title ?? '')
  const [tag, setTag] = useState(story?.value_tag ?? '')
  const [body, setBody] = useState(story?.body ?? '')
  const [image, setImage] = useState(story?.image_url ?? '')
  const [video, setVideo] = useState(story?.video_url ?? '')
  const [talk, setTalk] = useState(story?.talk_about ?? '')
  const [withQuestion, setWithQuestion] = useState(story ? !!story.question : true)
  const [question, setQuestion] = useState(story?.question ?? '')
  const [choices, setChoices] = useState<string[]>(story?.choices ?? ['', '', ''])
  const [correct, setCorrect] = useState<number>(story?.correct_index ?? 0)
  const [busy, setBusy] = useState<string | null>(null)
  const status = story?.status ?? 'draft'

  const filled = choices.map((c) => c.trim()).filter(Boolean)
  const questionOk = !withQuestion || (question.trim() && filled.length >= 2 && choices[correct]?.trim())
  const canSave = title.trim() && body.trim() && questionOk

  async function save(publish?: boolean) {
    setBusy(publish ? 'publish' : 'save')
    // Keep the right answer's position after blanks are dropped.
    const kept = choices.map((c, i) => ({ c: c.trim(), i })).filter((x) => x.c)
    const correctIndex = kept.findIndex((x) => x.i === correct)
    const { data, error } = await db.rpc('save_story', {
      p_id: story?.id ?? null,
      p_title: title,
      p_value_tag: tag,
      p_body: body,
      p_image_url: image,
      p_video_url: video,
      p_talk_about: talk,
      p_question: withQuestion ? question : null,
      p_choices: withQuestion ? kept.map((x) => x.c) : null,
      p_correct_index: withQuestion ? correctIndex : null,
    })
    if (error) {
      setBusy(null)
      const m = error.message
      return toast.error(
        m.includes('already answered')
          ? "Players have already answered the question, so it can't change now."
          : m.includes('violates') && m.includes('url')
            ? 'Links must start with https://'
            : "Couldn't save. Check the story and try again."
      )
    }
    const id = data as string
    if (publish) {
      const { error: e2 } = await db.rpc('set_story_status', { p_id: id, p_status: 'published' })
      if (e2) {
        setBusy(null)
        return toast.error("Saved, but couldn't publish. Try again.")
      }
    }
    setBusy(null)
    toast.success(publish ? 'Published. Families can read it now.' : 'Saved.')
    router.push(`/stories/${id}`)
    router.refresh()
  }

  async function setStatus(s: 'draft' | 'archived' | 'published') {
    if (!story) return
    setBusy(s)
    const { error } = await db.rpc('set_story_status', { p_id: story.id, p_status: s })
    setBusy(null)
    if (error) return toast.error("Couldn't change it. Try again.")
    toast.success(s === 'published' ? 'Published.' : s === 'archived' ? 'Archived. Families no longer see it.' : 'Moved back to draft.')
    router.refresh()
  }

  return (
    <div className="space-y-4">
      <section className="space-y-3 rounded-card bg-card p-4">
        <label className="block space-y-1">
          <span className={label}>Title</span>
          <input value={title} maxLength={100} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. The lost boot" className={field} />
        </label>
        <label className="block space-y-1">
          <span className={label}>Value</span>
          <input value={tag} maxLength={40} list="story-values" onChange={(e) => setTag(e.target.value)} placeholder="e.g. Kindness" className={field} />
          <datalist id="story-values">
            {tags.map((t) => (
              <option key={t} value={t} />
            ))}
          </datalist>
        </label>
        <label className="block space-y-1">
          <span className={label}>Story</span>
          <textarea value={body} maxLength={4000} rows={10} onChange={(e) => setBody(e.target.value)} placeholder="Keep it short: a minute or two to read aloud. Leave a blank line between paragraphs." className={area} />
          <span className="block text-right text-xs text-fp-ink-3">{body.length} / 4000</span>
        </label>
        <label className="block space-y-1">
          <span className={label}>Talk about it (optional)</span>
          <input value={talk} maxLength={300} onChange={(e) => setTalk(e.target.value)} placeholder="e.g. When did someone help you this week?" className={field} />
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block space-y-1">
            <span className={label}>Picture link (optional)</span>
            <input value={image} type="url" inputMode="url" maxLength={400} onChange={(e) => setImage(e.target.value)} placeholder="https://..." className={field} />
          </label>
          <label className="block space-y-1">
            <span className={label}>Video link (optional)</span>
            <input value={video} type="url" inputMode="url" maxLength={400} onChange={(e) => setVideo(e.target.value)} placeholder="https://youtube.com/..." className={field} />
          </label>
        </div>
      </section>

      <section className="space-y-3 rounded-card bg-card p-4">
        <label className="flex items-center gap-3">
          <input type="checkbox" checked={withQuestion} disabled={answered} onChange={(e) => setWithQuestion(e.target.checked)} className="h-5 w-5 accent-[#E4312B]" />
          <span className="text-[15px] font-semibold text-fp-ink">End with one quick question</span>
        </label>
        <p className="text-sm text-fp-ink-2">
          {withQuestion
            ? 'Players get their points when they pick the right answer. They can try again.'
            : 'Players get their points when they tap "We read it".'}
          {answered && ' Players have answered already, so the question is locked.'}
        </p>
        {withQuestion && (
          <>
            <label className="block space-y-1">
              <span className={label}>Question</span>
              <input value={question} maxLength={200} disabled={answered} onChange={(e) => setQuestion(e.target.value)} placeholder="e.g. What did Sam do with the boot?" className={field} />
            </label>
            <div className="space-y-2">
              <span className={label}>Answers (tick the right one)</span>
              {choices.map((c, i) => (
                <div key={i} className="flex items-center gap-2">
                  <input
                    type="radio"
                    name="correct"
                    aria-label={`Answer ${i + 1} is right`}
                    checked={correct === i}
                    disabled={answered}
                    onChange={() => setCorrect(i)}
                    className="h-5 w-5 shrink-0 accent-[#E4312B]"
                  />
                  <input
                    value={c}
                    maxLength={80}
                    disabled={answered}
                    onChange={(e) => setChoices(choices.map((x, j) => (j === i ? e.target.value : x)))}
                    placeholder={`Answer ${i + 1}`}
                    className={field}
                  />
                  {choices.length > 2 && !answered && (
                    <button
                      type="button"
                      aria-label="Remove answer"
                      onClick={() => {
                        setChoices(choices.filter((_, j) => j !== i))
                        if (correct === i) setCorrect(0)
                        else if (correct > i) setCorrect(correct - 1)
                      }}
                      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-fp-ink-3"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>
              ))}
              {choices.length < 4 && !answered && (
                <button type="button" onClick={() => setChoices([...choices, ''])} className="flex items-center gap-1 text-sm font-semibold text-primary">
                  <Plus className="h-4 w-4" /> Add an answer
                </button>
              )}
            </div>
          </>
        )}
      </section>

      <div className="flex flex-wrap gap-2">
        {status !== 'published' && (
          <button
            type="button"
            disabled={!canSave || !!busy}
            onClick={() => save(true)}
            className="flex h-12 flex-1 items-center justify-center gap-1.5 rounded-xl bg-primary px-4 text-base font-bold text-white disabled:opacity-40"
          >
            {busy === 'publish' && <Loader2 className="h-4 w-4 animate-spin" />} Save and publish
          </button>
        )}
        <button
          type="button"
          disabled={!canSave || !!busy}
          onClick={() => save()}
          className={`flex h-12 flex-1 items-center justify-center gap-1.5 rounded-xl px-4 text-base font-bold disabled:opacity-40 ${status === 'published' ? 'bg-primary text-white' : 'border border-[#DADADA] bg-white text-fp-ink'}`}
        >
          {busy === 'save' && <Loader2 className="h-4 w-4 animate-spin" />} {status === 'published' ? 'Save changes' : 'Save draft'}
        </button>
      </div>
      {story && (
        <div className="flex flex-wrap items-center gap-4 px-1 text-sm">
          <Link href={`/stories/${story.id}?preview=1`} className="font-semibold text-primary">
            Preview as a family
          </Link>
          {status === 'published' && (
            <button type="button" disabled={!!busy} onClick={() => setStatus('archived')} className="font-semibold text-fp-ink-2">
              Archive (hide from families)
            </button>
          )}
          {status === 'archived' && (
            <button type="button" disabled={!!busy} onClick={() => setStatus('published')} className="font-semibold text-fp-ink-2">
              Publish again
            </button>
          )}
        </div>
      )}
    </div>
  )
}
