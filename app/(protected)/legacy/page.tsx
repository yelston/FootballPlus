import Link from 'next/link'

const tools = [
  { href: '/legacy/attendance', name: 'Attendance', note: 'Old attendance list, calendar and analytics. New check-ins also appear here.' },
  { href: '/legacy/teams-log', name: 'Teams log', note: 'Session notes written by coaches.' },
  { href: '/legacy/funding-register', name: 'Funding register', note: 'Grants and their KPIs.' },
  { href: '/legacy/coaching', name: 'Coaching documents', note: 'Uploaded coaching files.' },
  { href: '/legacy/staff', name: 'Staff timesheets and costing', note: 'Hours and labour costs.' },
  { href: '/legacy/literacy', name: 'Literacy report', note: 'Reading levels and literacy sessions (was a tab in Reports).' },
  { href: '/legacy/staff-metrics', name: 'Staff weekly metrics', note: 'Weekly staff numbers (was a tab in Reports).' },
  { href: '/legacy/positions', name: 'Positions', note: 'Playing positions list.' },
  { href: '/legacy/house', name: 'Houses', note: 'House groups.' },
]

export default function LegacyIndexPage() {
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-3xl font-bold">Legacy</h1>
        <p className="text-muted-foreground">The previous system&apos;s tools, kept with all their data.</p>
      </div>
      <ul className="divide-y rounded-md border bg-card">
        {tools.map((t) => (
          <li key={t.href}>
            <Link href={t.href} className="block px-4 py-3 hover:bg-accent">
              <span className="font-medium">{t.name}</span>
              <span className="block text-sm text-muted-foreground">{t.note}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  )
}
