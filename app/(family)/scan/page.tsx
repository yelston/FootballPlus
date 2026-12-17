import { QrScanner } from '@/components/family/QrScanner'

export default function ScanPage() {
  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-4xl text-fp-ink">Scan to check in</h1>
        <p className="mt-1 text-[15px] text-fp-ink-2">Point your camera at the QR on your coach&apos;s phone.</p>
      </div>
      <QrScanner />
    </div>
  )
}
