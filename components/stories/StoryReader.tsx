'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { CheckCircle2, Loader2, MessageCircleHeart, PlayCircle, Star } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { untyped } from '@/lib/checkin/db'
import { useToast } from '@/components/ui/toast'
import { paragraphs, type StoryToRead } from '@/lib/stories'

type Kid = { player_id: string; name: string; done: boolean }

/** The story itself; shared by families and the staff preview. */
export function StoryBody({ story }: { story: StoryToRead }) {
  return (
    <article className="space-y-4">
      {story.value_tag && (
        <span className="inline-block rounded-full bg-fp-red/10 px-3 py-1 text-xs font-bold uppercase tracking-wide text-primary">{story.value_tag}</span>
      )}
      <h1 className="font-display text-4xl leading-none text-fp-ink">{story.title}</h1>
      {story.image_url && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={story.image_url} alt="" className="w-full rounded-card object-cover" />
      )}
      <div className="space-y-3 text-[17px] leading-relaxed text-fp-ink">
        {paragraphs(story.body).map((p, i) => (
          <p key={i} className="whitespace-pre-line">
            {p}
          </p>
        ))}
      </div>
      {story.video_url && (
        <a href={story.video_url} target="_blank" rel="noopener noreferrer" className="flex min-h-[56px] items-center gap-3 rounded-card bg-card px-4 py-3 text-[15px] font-semibold text-fp-ink">
          <PlayCircle className="h-6 w-6 shrink-0 text-primary" /> Watch the video
        </a>
      )}
      {story.talk_about && (
        <div className="flex items-start gap-3 rounded-card bg-[#FFF4D6] p-4">
          <MessageCircleHeart className="mt-0.5 h-5 w-5 shrink-0 text-fp-ink" />
          <div>
            <p className="text-xs font-bold uppercase tracking-wide text-fp-ink-2">Talk about it</p>
            <p className="text-[15px] text-fp-ink">{story.talk_about}</p>
          </div>
        </div>
      )}
    </article>
  )
}

/** Families: the quick question (or "We read it") for each child, with points. */
export function StoryReader({ story, kids }: { story: StoryToRead; kids: Kid[] }) {
  const db = useMemo(() => untyped(createClient()), [])
  const router = useRouter()
  const toast = useToast()
  const [done, setDone] = useState<Record<string, boolean>>(Object.fromEntries(kids.map((k) => [k.player_id, k.done])))
  const [wrong, setWrong] = useState<Record<string, number | null>>({})
  const [busy, setBusy] = useState<string | null>(null)
  const pts = story.points || 0

  async function answer(kid: Kid, choice: number | null) {
    setBusy(`${kid.player_id}:${choice}`)
    const { data, error } = await db.rpc('read_story', { p_story_id: story.id, p_player_id: kid.player_id, p_choice: choice })
    setBusy(null)
    if (error) return toast.error("Couldn't save. Try again.")
    const r = data as { result: 'read' | 'correct' | 'wrong'; points: number }
    if (r.result === 'wrong') {
      setWrong({ ...wrong, [kid.player_id]: choice })
      return
    }
    setDone({ ...done, [kid.player_id]: true })
    if (r.points > 0) toast.success(`Well done ${kid.name}! +${r.points} points`)
    router.refresh()
  }

  return (
    <section className="space-y-3">
      {kids.map((kid) => (
        <div key={kid.player_id} className="rounded-card bg-card p-4">
          {done[kid.player_id] ? (
            <p className="flex items-center gap-2 text-[15px] font-semibold text-fp-ink">
              <CheckCircle2 className="h-6 w-6 text-[#1E9E5A]" />
              {kids.length > 1 ? `${kid.name} has read this one` : 'You read this one'}
              {pts > 0 && <span className="ml-auto flex items-center gap-1 text-sm text-fp-ink-2"><Star className="h-4 w-4 fill-[#FFC93C] text-[#FFC93C]" /> {pts}</span>}
            </p>
          ) : story.question && story.choices ? (
            <div className="space-y-3">
              <p className="text-xs font-bold uppercase tracking-wide text-fp-ink-3">
                {kids.length > 1 ? `${kid.name}'s question` : 'Quick question'}
                {pts > 0 && ` · ${pts} points`}
              </p>
              <p className="text-[17px] font-semibold text-fp-ink">{story.question}</p>
              <div className="space-y-2">
                {story.choices.map((c, i) => (
                  <button
                    key={i}
                    type="button"
                    disabled={!!busy}
                    onClick={() => answer(kid, i)}
                    className={`flex min-h-[52px] w-full items-center justify-between gap-2 rounded-xl border px-4 py-2 text-left text-[15px] font-semibold disabled:opacity-60 ${
                      wrong[kid.player_id] === i ? 'border-[#DADADA] bg-fp-page text-fp-ink-3 line-through' : 'border-[#DADADA] bg-white text-fp-ink active:bg-fp-page'
                    }`}
                  >
                    {c}
                    {busy === `${kid.player_id}:${i}` && <Loader2 className="h-4 w-4 animate-spin" />}
                  </button>
                ))}
              </div>
              {wrong[kid.player_id] != null && <p className="text-sm font-semibold text-primary">Not quite. Have another look at the story and try again.</p>}
            </div>
          ) : (
            <button
              type="button"
              disabled={!!busy}
              onClick={() => answer(kid, null)}
              className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary text-base font-bold text-white disabled:opacity-60"
            >
              {busy === `${kid.player_id}:null` && <Loader2 className="h-4 w-4 animate-spin" />}
              {kids.length > 1 ? `${kid.name} read it` : 'We read it'}
              {pts > 0 && ` · +${pts}`}
            </button>
          )}
        </div>
      ))}
    </section>
  )
}
