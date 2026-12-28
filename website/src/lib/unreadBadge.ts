import { useEffect } from "react"
import { isTauri } from "@tauri-apps/api/core"
import { getCurrentWindow } from "@tauri-apps/api/window"
import { useChats } from "@/lib/chatHooks"
import { useUnreadNotifications } from "@/lib/notificationStore"
import { useRingingCount } from "@/lib/ringingCalls"

const COUNT_PREFIX = /^\(\d+\) /
// --color-unread, as a canvas can't read CSS variables
const DOT_COLOUR = "#3574d4"

export function unreadTotal(chats: { unread: boolean }[], bellUnread: number, ringing: number): number {
  return chats.filter((chat) => chat.unread).length + bellUnread + ringing
}

export function titleWithCount(title: string, count: number): string {
  const plain = title.replace(COUNT_PREFIX, "")
  return count > 0 ? `(${count}) ${plain}` : plain
}

let dot: Promise<Uint8Array> | null = null
let latest = 0

function dotIcon(): Promise<Uint8Array> {
  dot ??= (async () => {
    const canvas = new OffscreenCanvas(32, 32)
    const context = canvas.getContext("2d")!
    context.fillStyle = DOT_COLOUR
    context.beginPath()
    context.arc(21, 21, 10, 0, 2 * Math.PI)
    context.fill()
    return new Uint8Array(await (await canvas.convertToBlob({ type: "image/png" })).arrayBuffer())
  })()
  return dot
}

// Windows can only overlay a picture on the taskbar icon, so it gets a dot rather than a number
export async function setDesktopBadge(count: number): Promise<void> {
  const call = ++latest
  try {
    const window = getCurrentWindow()
    if (!navigator.userAgent.includes("Windows")) {
      await window.setBadgeCount(count > 0 ? count : undefined)
      return
    }
    const icon = count > 0 ? await dotIcon() : undefined
    if (call === latest) await window.setOverlayIcon(icon)
  } catch {
    return
  }
}

function prefixTitle(count: number) {
  const next = titleWithCount(document.title, count)
  if (next !== document.title) document.title = next
}

function showCount(count: number) {
  prefixTitle(count)
  if (isTauri()) void setDesktopBadge(count)
  else if ("setAppBadge" in navigator) void (count > 0 ? navigator.setAppBadge(count) : navigator.clearAppBadge()).catch(() => {})
}

export function useUnreadBadge(): void {
  const count = unreadTotal(useChats().chats, useUnreadNotifications(), useRingingCount())
  useEffect(() => {
    showCount(count)
    const title = document.querySelector("title")
    const observer = new MutationObserver(() => prefixTitle(count))
    if (title) observer.observe(title, { childList: true, characterData: true, subtree: true })
    return () => observer.disconnect()
  }, [count])
  useEffect(() => () => showCount(0), [])
}
