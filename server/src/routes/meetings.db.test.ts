import type { FastifyInstance } from "fastify"
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"

const livekit = vi.hoisted(() => {
  process.env.LIVEKIT_API_KEY ||= "test-key"
  process.env.LIVEKIT_API_SECRET ||= "test-secret-that-is-long-enough-for-livekit"
  return {
    deleteRoom: vi.fn(async (_room: string) => {}),
    sendData: vi.fn(async () => {}),
    listParticipants: vi.fn(async () => []),
  }
})
vi.mock("../services/liveRooms", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../services/liveRooms")>()),
  roomService: livekit,
}))

import { caller, testApp } from "../test/app"
import { makeEvent, makeUser, makeWorkspace } from "../test/factories"

let app: FastifyInstance
let orgId: string
let starter: ReturnType<typeof caller>
let invitee: ReturnType<typeof caller>
let inviteeId: string

const meetNow = async () => (await starter("POST", "/api/meetings/instant")).json().roomName as string
const tokenFor = (as: ReturnType<typeof caller>, roomName: string) => as("POST", "/api/meetings/token", { roomName })

beforeAll(async () => {
  app = await testApp()
  ;({ orgId } = await makeWorkspace())
  starter = caller(app, await makeUser(orgId))
  inviteeId = await makeUser(orgId)
  invitee = caller(app, inviteeId)
})

afterAll(() => app.close())

beforeEach(() => vi.clearAllMocks())

describe("ending a call", () => {
  it("lets the starter end a meet-now call, after which its link is dead", async () => {
    const roomName = await meetNow()
    expect((await starter("POST", "/api/meetings/end", { roomName })).statusCode).toBe(204)
    expect(livekit.deleteRoom).toHaveBeenCalledWith(roomName)
    const again = await tokenFor(starter, roomName)
    expect([again.statusCode, again.json().error]).toEqual([410, "This call has ended"])
  })

  it("refuses anyone but the starter", async () => {
    const roomName = await meetNow()
    await starter("POST", "/api/meetings/invite", { roomName, targetUserId: inviteeId })
    expect((await invitee("POST", "/api/meetings/end", { roomName })).statusCode).toBe(403)
    expect(livekit.deleteRoom).not.toHaveBeenCalled()
    expect((await tokenFor(invitee, roomName)).statusCode).toBe(200)
  })

  it("tells the call page who may end it", async () => {
    const roomName = await meetNow()
    await starter("POST", "/api/meetings/invite", { roomName, targetUserId: inviteeId })
    expect((await tokenFor(starter, roomName)).json().canEnd).toBe(true)
    expect((await tokenFor(invitee, roomName)).json().canEnd).toBe(false)
  })

  it("ends a scheduled meeting but keeps its link", async () => {
    const organiserId = await makeUser(orgId)
    const organiser = caller(app, organiserId)
    const eventId = await makeEvent(orgId, organiserId, {
      title: "Standup",
      startsAt: "2026-12-29T09:00:00Z",
      endsAt: "2026-12-29T09:15:00Z",
      videoCall: true,
    })
    const roomName = `meeting-${eventId}`
    expect((await organiser("POST", "/api/meetings/end", { roomName })).statusCode).toBe(204)
    expect(livekit.deleteRoom).toHaveBeenCalledWith(roomName)
    expect((await tokenFor(organiser, roomName)).statusCode).toBe(200)
  })

  it("turns a guest away from an ended call", async () => {
    const roomName = await meetNow()
    await starter("POST", "/api/meetings/end", { roomName })
    const knock = await app.inject({ method: "POST", url: "/api/meetings/guest-request", payload: { roomName, name: "Guest" } })
    expect([knock.statusCode, knock.json().error]).toEqual([410, "This call has ended"])
  })

  it("still marks the call ended when LiveKit fails", async () => {
    const roomName = await meetNow()
    livekit.deleteRoom.mockRejectedValueOnce(new Error("livekit down"))
    expect((await starter("POST", "/api/meetings/end", { roomName })).statusCode).toBe(204)
    expect((await tokenFor(starter, roomName)).statusCode).toBe(410)
  })

  it("answers 404 for another workspace's room", async () => {
    const elsewhere = caller(app, (await makeWorkspace()).adminId)
    const theirs = (await elsewhere("POST", "/api/meetings/instant")).json().roomName as string
    expect((await starter("POST", "/api/meetings/end", { roomName: theirs })).statusCode).toBe(404)
    expect(livekit.deleteRoom).not.toHaveBeenCalled()
  })

  it("lets a group call's starter end it, refuses another member, and gives the chat a new room next time", async () => {
    const group = (await starter("POST", "/api/group-chats", { name: "Crew", member_ids: [inviteeId] })).json().id as string
    const roomName = (await starter("POST", `/api/chats/group/${group}/call`)).json().roomName as string
    expect((await invitee("POST", "/api/meetings/end", { roomName })).statusCode).toBe(403)
    expect((await starter("POST", "/api/meetings/end", { roomName })).statusCode).toBe(204)
    expect((await tokenFor(invitee, roomName)).statusCode).toBe(410)
    const next = (await invitee("POST", `/api/chats/group/${group}/call`)).json().roomName as string
    expect(next).not.toBe(roomName)
  })

  it("refuses a starter who was removed from the group since", async () => {
    const adminId = await makeUser(orgId)
    const admin = caller(app, adminId)
    const leaverId = await makeUser(orgId)
    const leaver = caller(app, leaverId)
    const group = (await admin("POST", "/api/group-chats", { name: "Crew", member_ids: [leaverId, inviteeId] })).json().id as string
    const roomName = (await leaver("POST", `/api/chats/group/${group}/call`)).json().roomName as string
    expect((await admin("DELETE", `/api/group-chats/${group}/members/${leaverId}`)).statusCode).toBeLessThan(300)
    expect((await leaver("POST", "/api/meetings/end", { roomName })).statusCode).toBe(403)
    expect(livekit.deleteRoom).not.toHaveBeenCalled()
  })

  it("lets a one-to-one call's caller end it and keeps the link for their next call", async () => {
    const roomName = (await starter("POST", `/api/chats/dm/${inviteeId}/call`)).json().roomName as string
    expect((await invitee("POST", "/api/meetings/end", { roomName })).statusCode).toBe(403)
    expect((await starter("POST", "/api/meetings/end", { roomName })).statusCode).toBe(204)
    expect((await tokenFor(invitee, roomName)).statusCode).toBe(200)
  })

  it("shows an ended call as over in the chat at once, even within its first minutes", async () => {
    const callerId = await makeUser(orgId)
    const calleeId = await makeUser(orgId)
    const [from, to] = [caller(app, callerId), caller(app, calleeId)]
    const roomName = (await from("POST", `/api/chats/dm/${calleeId}/call`)).json().roomName as string
    const callIn = async () =>
      ((await to("GET", `/api/messages/conversation/${callerId}`)).json() as { kind: string; live: boolean }[])
        .filter((m) => m.kind === "call")
        .at(-1)
    expect((await callIn())?.live).toBe(true)
    await from("POST", "/api/meetings/end", { roomName })
    expect((await callIn())?.live).toBe(false)
  })
})
