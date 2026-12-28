import { describe, expect, it, vi } from "vitest"
import { act, render, renderHook, screen } from "@testing-library/react"
import { MemoryRouter } from "react-router"

const socket = vi.hoisted(() => ({
  invite: (_data: Record<string, unknown>) => {},
  presence: (_event: { roomName: string; count: number }) => {},
}))
vi.mock("@/lib/socket", () => ({
  onMeetingInvite: (callback: typeof socket.invite) => ((socket.invite = callback), () => {}),
  onMeetingInviteDeclined: () => () => {},
  onRoomPresence: (callback: typeof socket.presence) => ((socket.presence = callback), () => {}),
  emitMeetingInviteDeclined: () => {},
}))
vi.mock("@/lib/meetingWindow", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/meetingWindow")>()),
  claimForWindow: async () => false,
  openMeetingWindow: async () => {},
}))
vi.mock("@/lib/notify", () => ({ notify: async () => {} }))
vi.mock("@/lib/presenceStore", () => ({ doNotDisturb: () => false, useOwnStatus: () => null }))

import { useRingingCount } from "@/lib/ringingCalls"
import { IncomingCalls } from "./IncomingCalls"

const ROOM = "o12345678-dm-11111111-1111-4111-8111-111111111111-22222222-2222-4222-8222-222222222222"
const MEETING = "o12345678-meet-now"

describe("IncomingCalls", () => {
  it("stops ringing once the call it rings for has nobody left in it, as when it was ended", () => {
    render(
      <MemoryRouter>
        <IncomingCalls />
      </MemoryRouter>,
    )
    act(() => socket.invite({ roomName: ROOM, callerId: "u1", callerName: "Emelie", title: "" }))
    expect(screen.getByText("Emelie is calling")).toBeTruthy()
    act(() => socket.presence({ roomName: ROOM, count: 1 }))
    expect(screen.getByText("Emelie is calling")).toBeTruthy()
    act(() => socket.presence({ roomName: ROOM.toUpperCase(), count: 0 }))
    expect(screen.queryByRole("region", { name: "Incoming calls" })).toBeNull()
  })

  it("counts ringing invites for the badge, leaving out calls a chat message already counts", () => {
    const count = renderHook(() => useRingingCount())
    const view = render(
      <MemoryRouter>
        <IncomingCalls />
      </MemoryRouter>,
    )
    act(() => socket.invite({ roomName: MEETING, callerId: "u1", callerName: "Emelie", title: "" }))
    act(() => socket.invite({ roomName: ROOM, callerId: "u2", callerName: "Sam", title: "", chat: { kind: "dm", id: "c1" } }))
    expect(count.result.current).toBe(1)
    act(() => socket.presence({ roomName: MEETING, count: 0 }))
    expect(count.result.current).toBe(0)
    act(() => socket.invite({ roomName: MEETING, callerId: "u1", callerName: "Emelie", title: "" }))
    expect(count.result.current).toBe(1)
    view.unmount()
    expect(count.result.current).toBe(0)
  })
})
