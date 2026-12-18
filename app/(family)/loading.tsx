// Shown straight away while a family page loads.
export default function Loading() {
  return (
    <div className="animate-pulse space-y-4 p-4" aria-busy="true" aria-label="Loading">
      <div className="h-8 w-48 rounded-lg bg-black/10" />
      <div className="h-32 rounded-card bg-card" />
      <div className="h-24 rounded-card bg-card" />
    </div>
  )
}
