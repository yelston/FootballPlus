import Link from 'next/link'
import { ChevronRight } from 'lucide-react'
import { niceDate, type ReviewEntry } from '@/lib/reviews'

/** Player profile: the latest coach review, with a link to all reviews. */
export function LatestReviewCard({ playerId, latest, count }: { playerId: string; latest: ReviewEntry | null; count: number }) {
  return (
    <section className="mt-4 space-y-3 rounded-card bg-card p-5">
      <div className="flex items-baseline gap-2">
        <h2 className="flex-1 text-[17px] font-bold text-fp-ink">Coach review</h2>
        <Link href={`/reviews/${playerId}`} className="inline-flex items-center text-sm font-semibold text-primary">
          {count > 1 ? `All ${count} reviews` : latest ? 'Open' : 'Write a review'} <ChevronRight className="h-4 w-4" />
        </Link>
      </div>
      {latest ? (
        <>
          <p className="text-[13px] text-fp-ink-2">
            {niceDate(latest.review_date)}
            {latest.reviewer_name && ` · ${latest.reviewer_name}`}
          </p>
          {(
            [
              ['Strengths', latest.strengths],
              ['Development focus', latest.development_focus],
              ['Coach summary', latest.summary],
            ] as const
          ).map(([label, text]) =>
            text ? (
              <div key={label}>
                <p className="text-[12px] font-bold uppercase tracking-wide text-fp-ink-3">{label}</p>
                <p className="whitespace-pre-line text-[15px] text-fp-ink">{text}</p>
              </div>
            ) : null
          )}
        </>
      ) : (
        <p className="text-sm text-fp-ink-2">No review yet.</p>
      )}
    </section>
  )
}
