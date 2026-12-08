import { useEffect, useState, useSyncExternalStore } from "react"
import type { LocalVideoTrack } from "livekit-client"
import catsDark from "@/assets/call-background-cats-dark.png"
import catsLight from "@/assets/call-background-cats.png"

const EFFECTS = ["none", "blur", "blur-strong", "cats", "cats-dark"] as const
export type CameraBackground = (typeof EFFECTS)[number]

const IMAGES: Partial<Record<CameraBackground, string>> = { cats: catsLight, "cats-dark": catsDark }
const BLUR_RADIUS: Partial<Record<CameraBackground, number>> = { blur: 10, "blur-strong": 25 }
const STORAGE_KEY = "nerla-call-background"
const PROCESSOR_NAME = "nerla-camera-background"
const MASK = { maskBlending: "binary", temporalSmoothing: true } as const

export function parseBackground(raw: string | null): CameraBackground {
  return EFFECTS.find((effect) => effect === raw) ?? "none"
}

function stored(): CameraBackground {
  try {
    return parseBackground(localStorage.getItem(STORAGE_KEY))
  } catch {
    return "none"
  }
}

let current = stored()
const listeners = new Set<() => void>()

export function setCameraBackground(next: CameraBackground): void {
  current = next
  try {
    localStorage.setItem(STORAGE_KEY, next)
  } catch {
    // Storage can be blocked, the choice then lasts for this visit only
  }
  for (const listener of listeners) listener()
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export const useCameraBackground = () => useSyncExternalStore(subscribe, () => current)

const assetPaths = () => {
  const base = new URL(`${import.meta.env.BASE_URL}mediapipe/`, window.location.href).href
  return { tasksVisionFileSet: base.slice(0, -1), modelAssetPath: `${base}selfie_segmenter.tflite` }
}

// Loaded only on the call screens, and MediaPipe's runtime only once a background is picked
let processors: Promise<typeof import("@livekit/track-processors")> | undefined
const loadProcessors = () => (processors ??= import("@livekit/track-processors"))

/** Whether this browser can run a background, false until that is known */
export function useBackgroundsSupported(): boolean {
  const [supported, setSupported] = useState(false)
  useEffect(() => {
    let live = true
    loadProcessors()
      .then((m) => live && setSupported(m.supportsBackgroundProcessors()))
      .catch(() => {})
    return () => {
      live = false
    }
  }, [])
  return supported
}

async function apply(track: LocalVideoTrack, background: CameraBackground) {
  const running = track.getProcessor()
  if (background === "none") {
    if (running) await track.stopProcessor()
    return
  }
  const m = await loadProcessors()
  if (!m.supportsBackgroundProcessors()) return
  const image = IMAGES[background]
  const options = image
    ? ({ mode: "virtual-background", imagePath: image } as const)
    : ({ mode: "background-blur", blurRadius: BLUR_RADIUS[background] } as const)
  if (running instanceof m.BackgroundProcessorWrapper) await running.switchTo(options)
  else await track.setProcessor(m.BackgroundProcessor({ ...options, ...MASK, assetPaths: assetPaths() }, PROCESSOR_NAME))
}

// One change at a time, so a quick run of picks ends on the last one
let queue = Promise.resolve()

export function useApplyCameraBackground(track: LocalVideoTrack | undefined, onError?: () => void): void {
  const background = useCameraBackground()
  useEffect(() => {
    if (!track) return
    const run = queue.then(() => apply(track, background))
    queue = run.catch(() => {})
    run.catch((error: unknown) => {
      console.error("Camera background failed:", error)
      onError?.()
    })
  }, [track, background, onError])
}
