// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest"
import { act, renderHook, waitFor } from "@testing-library/react"
import type { LocalVideoTrack } from "livekit-client"

const processors = vi.hoisted(() => {
  class BackgroundProcessorWrapper {
    switchTo = vi.fn(async () => {})
  }
  return {
    BackgroundProcessorWrapper,
    BackgroundProcessor: vi.fn(() => new BackgroundProcessorWrapper()),
    supportsBackgroundProcessors: () => true,
  }
})
vi.mock("@livekit/track-processors", () => processors)

import { setCameraBackground, useApplyCameraBackground } from "./cameraBackground"

function fakeTrack() {
  let processor: unknown
  return {
    getProcessor: () => processor,
    setProcessor: vi.fn(async (next: unknown) => {
      processor = next
    }),
    stopProcessor: vi.fn(async () => {
      processor = undefined
    }),
  }
}

describe("camera background", () => {
  it("puts each pick on the camera in order, from Nerla's own files, and None takes it off", async () => {
    const track = fakeTrack()
    renderHook(() => useApplyCameraBackground(track as unknown as LocalVideoTrack))
    act(() => setCameraBackground("blur"))
    act(() => setCameraBackground("none"))

    await waitFor(() => expect(track.stopProcessor).toHaveBeenCalledOnce())
    expect(track.setProcessor).toHaveBeenCalledOnce()
    expect(track.setProcessor.mock.invocationCallOrder[0]).toBeLessThan(track.stopProcessor.mock.invocationCallOrder[0])
    expect(processors.BackgroundProcessor).toHaveBeenCalledWith(
      expect.objectContaining({
        mode: "background-blur",
        blurRadius: 10,
        assetPaths: {
          tasksVisionFileSet: `${window.location.origin}/mediapipe`,
          modelAssetPath: `${window.location.origin}/mediapipe/selfie_segmenter.tflite`,
        },
      }),
      "nerla-camera-background",
    )
    expect(localStorage.getItem("nerla-call-background")).toBe("none")
  })
})
