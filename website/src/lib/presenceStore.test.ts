// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest"
import { renderHook } from "@testing-library/react"

const query = vi.hoisted(() => vi.fn())
vi.mock("@/lib/api/users", () => ({ presenceAPI: { query } }))
vi.mock("@/lib/socket", () => ({ onPresence: vi.fn(), onPresenceCalendar: vi.fn(), onSocketReconnect: vi.fn(), setPresenceIdle: vi.fn() }))

import { stopPresence, usePresenceEntry } from "./presenceStore"

afterEach(() => {
  stopPresence()
  vi.useRealTimers()
})

it("asks again at most every 10 seconds when the browser's clock is ahead of the server's", async () => {
  vi.useFakeTimers()
  // The server's next change is a moment this browser already counts as past
  const changesAt = new Date(Date.now() - 60_000).toISOString()
  query.mockImplementation(async (ids: string[]) => ({
    people: Object.fromEntries(
      ids.map((id) => [id, { online: true, idle: false, inCall: false, status: null, availability: { kind: null }, changesAt }]),
    ),
  }))
  renderHook(() => usePresenceEntry("user-1"))
  await vi.advanceTimersByTimeAsync(60_000)
  expect(query.mock.calls.length).toBeLessThanOrEqual(7)
})
