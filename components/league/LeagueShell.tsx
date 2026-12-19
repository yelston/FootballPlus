import Image from 'next/image'

/** Simple branded frame for the public league pages (no login, no sidebar). */
export function LeagueShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-dvh bg-fp-page">
      <div className="mx-auto max-w-lg px-4 pb-16 pt-6">
        <div className="mb-5 flex items-center gap-3">
          <Image src="/images/logo/FP Logo.png" alt="Football Plus" width={48} height={34} className="h-[34px] w-auto" />
          <span className="text-[13px] font-semibold text-fp-ink-2">Champions Football League</span>
        </div>
        {children}
      </div>
    </div>
  )
}
