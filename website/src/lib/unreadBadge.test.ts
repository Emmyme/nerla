import { afterEach, describe, expect, it, vi } from "vitest"

const win = vi.hoisted(() => ({
  setBadgeCount: vi.fn(async (_count?: number) => {}),
  setOverlayIcon: vi.fn(async (_icon?: Uint8Array) => {}),
}))
vi.mock("@tauri-apps/api/window", () => ({ getCurrentWindow: () => win }))

import { setDesktopBadge, titleWithCount, unreadTotal } from "./unreadBadge"

afterEach(() => {
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

describe("unreadTotal", () => {
  it("adds chats with unread messages, unread bell notifications and ringing calls", () => {
    expect(unreadTotal([{ unread: true }, { unread: false }, { unread: true }], 1, 0)).toBe(3)
    expect(unreadTotal([{ unread: true }], 1, 2)).toBe(4)
    expect(unreadTotal([], 0, 0)).toBe(0)
  })
})

describe("titleWithCount", () => {
  it("puts the count in front and never stacks it", () => {
    expect(titleWithCount("Messages · Nerla", 3)).toBe("(3) Messages · Nerla")
    expect(titleWithCount("(3) Messages · Nerla", 2)).toBe("(2) Messages · Nerla")
    expect(titleWithCount("(2) Messages · Nerla", 0)).toBe("Messages · Nerla")
  })
})

describe("setDesktopBadge", () => {
  const stubUserAgent = (userAgent: string) => vi.stubGlobal("navigator", { userAgent })

  const drawn = { fillStyle: "" }
  const stubCanvas = () =>
    vi.stubGlobal(
      "OffscreenCanvas",
      class {
        getContext = () => Object.assign(drawn, { beginPath() {}, arc() {}, fill() {} })
        convertToBlob = () => new Promise<Blob>((done) => setTimeout(() => done(new Blob([new Uint8Array([137, 80, 78, 71])])), 5))
      },
    )

  it("uses a number on macOS and a dot in the unread colour on Windows, never the other platform's call", async () => {
    stubCanvas()
    stubUserAgent("Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0)")
    await setDesktopBadge(4)
    await setDesktopBadge(0)
    expect(win.setBadgeCount.mock.calls).toEqual([[4], [undefined]])
    expect(win.setOverlayIcon).not.toHaveBeenCalled()

    vi.clearAllMocks()
    stubUserAgent("Mozilla/5.0 (Windows NT 10.0; Win64; x64)")
    await setDesktopBadge(2)
    await setDesktopBadge(0)
    expect(win.setOverlayIcon.mock.calls[0][0]).toBeInstanceOf(Uint8Array)
    expect(win.setOverlayIcon.mock.calls[1]).toEqual([undefined])
    expect(win.setBadgeCount).not.toHaveBeenCalled()
    expect(drawn.fillStyle).toBe("#3574d4")
  })

  it("never lets a late Windows dot land after a clear", async () => {
    stubCanvas()
    stubUserAgent("Mozilla/5.0 (Windows NT 10.0; Win64; x64)")
    await Promise.all([setDesktopBadge(1), setDesktopBadge(0)])
    expect(win.setOverlayIcon.mock.calls.at(-1)).toEqual([undefined])
  })
})
