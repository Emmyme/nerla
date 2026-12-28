// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest"
import { renderHook, waitFor } from "@testing-library/react"

const counts = vi.hoisted(() => ({ chats: 0, bell: 0, ringing: 0 }))
vi.mock("@/lib/chatHooks", () => ({
  useChats: () => ({ chats: [...Array(counts.chats).fill({ unread: true }), { unread: false }] }),
}))
vi.mock("@/lib/notificationStore", () => ({ useUnreadNotifications: () => counts.bell }))
vi.mock("@/lib/ringingCalls", () => ({ useRingingCount: () => counts.ringing }))
vi.mock("@tauri-apps/api/core", () => ({ isTauri: () => false }))

import { useUnreadBadge } from "./unreadBadge"

const setCounts = (next: Partial<typeof counts>) => Object.assign(counts, next)

afterEach(() => {
  setCounts({ chats: 0, bell: 0, ringing: 0 })
  Reflect.deleteProperty(navigator, "setAppBadge")
  Reflect.deleteProperty(navigator, "clearAppBadge")
})

describe("useUnreadBadge", () => {
  it("prefixes the title, also one a page writes afterwards, and clears at zero", async () => {
    setCounts({ chats: 2, bell: 1 })
    document.title = "Messages · Nerla"
    const view = renderHook(() => useUnreadBadge())
    expect(document.title).toBe("(3) Messages · Nerla")
    document.title = "Files · Nerla"
    await waitFor(() => expect(document.title).toBe("(3) Files · Nerla"))
    setCounts({ chats: 0, bell: 0 })
    view.rerender()
    expect(document.title).toBe("Files · Nerla")
    view.unmount()
  })

  it("sets the installed app's badge where the browser has one, and is quiet where it doesn't", () => {
    const setAppBadge = vi.fn(async () => {})
    const clearAppBadge = vi.fn(async () => {})
    Object.assign(navigator, { setAppBadge, clearAppBadge })
    setCounts({ chats: 1, bell: 0 })
    const view = renderHook(() => useUnreadBadge())
    expect(setAppBadge).toHaveBeenCalledWith(1)
    setCounts({ chats: 0, bell: 0 })
    view.rerender()
    expect(clearAppBadge).toHaveBeenCalled()
    view.unmount()

    Reflect.deleteProperty(navigator, "setAppBadge")
    Reflect.deleteProperty(navigator, "clearAppBadge")
    expect(() => renderHook(() => useUnreadBadge()).unmount()).not.toThrow()
  })

  it("clears the title and the app badge when the shell goes, as at sign-out", () => {
    const clearAppBadge = vi.fn(async () => {})
    Object.assign(navigator, { setAppBadge: vi.fn(async () => {}), clearAppBadge })
    setCounts({ chats: 2, bell: 0 })
    document.title = "Messages · Nerla"
    const view = renderHook(() => useUnreadBadge())
    expect(document.title).toBe("(2) Messages · Nerla")
    view.unmount()
    expect(document.title).toBe("Messages · Nerla")
    expect(clearAppBadge).toHaveBeenCalled()
  })

  it("shows a ringing call, so a call reaches someone who is away", () => {
    setCounts({ ringing: 1 })
    document.title = "Home · Nerla"
    const view = renderHook(() => useUnreadBadge())
    expect(document.title).toBe("(1) Home · Nerla")
    setCounts({ ringing: 0 })
    view.rerender()
    expect(document.title).toBe("Home · Nerla")
    view.unmount()
  })
})
