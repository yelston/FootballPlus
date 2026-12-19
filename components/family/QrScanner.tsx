'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import jsQR from 'jsqr'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

/** Pulls the code out of a scanned check-in link (…/c?k=CODE) or a typed code. */
function extractCode(text: string): string | null {
  try {
    const url = new URL(text)
    const k = url.searchParams.get('k')
    if (url.pathname === '/c' && k) return k
  } catch {
    // not a link
  }
  const clean = text.toUpperCase().replace(/[^A-Z0-9]/g, '')
  return clean.length === 8 ? clean : null
}

/**
 * In-app scanner. Needed because an iPhone Home Screen app keeps its own sign-in,
 * separate from Safari, so scanning with the Camera app would open a signed-out page.
 */
export function QrScanner() {
  const router = useRouter()
  const videoRef = useRef<HTMLVideoElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [state, setState] = useState<'starting' | 'scanning' | 'denied'>('starting')
  const [typed, setTyped] = useState('')
  const [typedError, setTypedError] = useState(false)

  useEffect(() => {
    let stream: MediaStream | null = null
    let raf = 0
    let stopped = false

    async function start() {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        })
        const video = videoRef.current
        if (!video || stopped) return
        video.srcObject = stream
        video.setAttribute('playsinline', 'true')
        await video.play()
        setState('scanning')
        tick()
      } catch {
        setState('denied')
      }
    }

    function tick() {
      if (stopped) return
      const video = videoRef.current
      const canvas = canvasRef.current
      if (video && canvas && video.readyState === video.HAVE_ENOUGH_DATA) {
        const w = 480
        const h = Math.round((video.videoHeight / video.videoWidth) * w) || 480
        canvas.width = w
        canvas.height = h
        const ctx = canvas.getContext('2d', { willReadFrequently: true })
        if (ctx) {
          ctx.drawImage(video, 0, 0, w, h)
          const found = jsQR(ctx.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: 'dontInvert' })
          const code = found ? extractCode(found.data) : null
          if (code) {
            stopped = true
            if (navigator.vibrate) navigator.vibrate(60)
            router.push(`/c?k=${encodeURIComponent(code)}`)
            return
          }
        }
      }
      raf = requestAnimationFrame(tick)
    }

    start()
    return () => {
      stopped = true
      cancelAnimationFrame(raf)
      stream?.getTracks().forEach((t) => t.stop())
    }
  }, [router])

  return (
    <div className="space-y-5">
      <div className="relative aspect-square w-full overflow-hidden rounded-card bg-fp-ink">
        <video ref={videoRef} muted playsInline className="h-full w-full object-cover" />
        <canvas ref={canvasRef} className="hidden" />
        {state === 'scanning' && (
          <div className="pointer-events-none absolute inset-[15%] rounded-3xl border-4 border-white/80" />
        )}
        {state !== 'scanning' && (
          <div className="absolute inset-0 flex items-center justify-center p-6 text-center text-[15px] text-white/90">
            {state === 'starting'
              ? 'Starting the camera…'
              : 'The camera is blocked. Allow camera access for this app in your phone settings, or type the code below.'}
          </div>
        )}
      </div>

      <form
        className="space-y-2 rounded-card bg-card p-4"
        onSubmit={(e) => {
          e.preventDefault()
          const code = extractCode(typed)
          if (!code) return setTypedError(true)
          router.push(`/c?k=${code}`)
        }}
      >
        <label htmlFor="typed" className="text-sm font-medium text-fp-ink">
          Can&apos;t scan? Type the 8-letter code under the coach&apos;s QR
        </label>
        <div className="flex gap-2">
          <Input
            id="typed"
            value={typed}
            onChange={(e) => {
              setTypedError(false)
              setTyped(e.target.value.toUpperCase().slice(0, 9))
            }}
            autoCapitalize="characters"
            autoComplete="off"
            className="font-display text-xl tracking-widest"
            placeholder="ABCD2345"
          />
          <Button type="submit">Check in</Button>
        </div>
        {typedError && <p className="text-sm text-status-absent">That code should be 8 letters and numbers.</p>}
      </form>
    </div>
  )
}
