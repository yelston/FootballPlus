/** Education: short value stories (045). Read together, answer one quick question, earn points. */

export interface StoryOverview {
  id: string
  title: string
  value_tag: string | null
  status: 'draft' | 'published' | 'archived'
  published_at: string | null
  has_question: boolean
  readers: number
  answered: number
  updated_at: string
}

export interface StoryFull {
  id: string
  title: string
  value_tag: string | null
  body: string
  image_url: string | null
  video_url: string | null
  talk_about: string | null
  question: string | null
  choices: string[] | null
  correct_index: number | null
  status: 'draft' | 'published' | 'archived'
}

export interface StoryToRead {
  id: string
  title: string
  value_tag: string | null
  body: string
  image_url: string | null
  video_url: string | null
  talk_about: string | null
  question: string | null
  choices: string[] | null
  points: number | null
  status: string
}

export interface FamilyStoryRow {
  story_id: string
  title: string
  value_tag: string | null
  image_url: string | null
  published_at: string
  has_question: boolean
  player_id: string
  first_name: string
  preferred_name: string | null
  read: boolean
  done: boolean
}

export interface FamilyStory {
  story_id: string
  title: string
  value_tag: string | null
  image_url: string | null
  published_at: string
  kids: { player_id: string; name: string; done: boolean }[]
}

/** One entry per story, with each child's progress. */
export function groupFamilyStories(rows: FamilyStoryRow[]): FamilyStory[] {
  const map = new Map<string, FamilyStory>()
  for (const r of rows) {
    const s = map.get(r.story_id) ?? { story_id: r.story_id, title: r.title, value_tag: r.value_tag, image_url: r.image_url, published_at: r.published_at, kids: [] }
    s.kids.push({ player_id: r.player_id, name: r.preferred_name || r.first_name, done: r.done })
    map.set(r.story_id, s)
  }
  return Array.from(map.values())
}

/** Story text split into paragraphs on blank lines. */
export function paragraphs(body: string): string[] {
  return body.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean)
}
