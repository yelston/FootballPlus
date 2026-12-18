// Shown straight away while a staff page loads, so a tap never feels ignored.
export default function Loading() {
  return (
    <div className="animate-pulse space-y-5" aria-busy="true" aria-label="Loading">
      <div className="h-4 w-40 rounded bg-black/5" />
      <div className="h-10 w-64 rounded-lg bg-black/10" />
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="h-28 rounded-card bg-card" />
        <div className="h-28 rounded-card bg-card" />
        <div className="h-28 rounded-card bg-card" />
      </div>
      <div className="h-64 rounded-card bg-card" />
    </div>
  )
}
