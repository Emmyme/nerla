import { expect, it, vi } from "vitest"

const win = vi.hoisted(() => ({ setBadgeCount: vi.fn(async () => {}), setOverlayIcon: vi.fn(async (_icon?: Uint8Array) => {}) }))
vi.mock("@tauri-apps/api/window", () => ({ getCurrentWindow: () => win }))

import { setDesktopBadge } from "./unreadBadge"

it("never lets a late Windows dot land after a clear", async () => {
  vi.stubGlobal("navigator", { userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64)" })
  vi.stubGlobal(
    "OffscreenCanvas",
    class {
      getContext = () => ({ beginPath() {}, arc() {}, fill() {}, fillStyle: "" })
      convertToBlob = () => new Promise<Blob>((done) => setTimeout(() => done(new Blob([new Uint8Array([137])])), 5))
    },
  )
  await Promise.all([setDesktopBadge(1), setDesktopBadge(0)])
  expect(win.setOverlayIcon.mock.calls.at(-1)).toEqual([undefined])
  vi.unstubAllGlobals()
})
