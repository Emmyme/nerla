import { and, asc, desc, eq, inArray, sql } from "drizzle-orm"
import { DataPacket_Kind } from "livekit-server-sdk"
import { calendarEvents, db, endedCalls, meetingParticipants, messages } from "../db"
import { roomKind } from "../utils/meetingRooms"
import { liveEvent } from "../utils/trash"
import { withTimeout } from "../utils/timedCheck"
import { roomService } from "./liveRooms"

const ENDED_TOPIC = "nerla-ended"
const LIVEKIT_TIMEOUT_MS = 2500

/** Meet now: the room's creator. Chat calls: who posted the call. Scheduled: the organizer */
export async function callStarter(organizationId: string, roomName: string): Promise<string | null> {
  const room = roomKind(roomName)
  if (room.kind === "scheduled") {
    const event = await db.query.calendarEvents.findFirst({
      where: and(eq(calendarEvents.id, room.eventId), eq(calendarEvents.organizationId, organizationId), liveEvent),
      columns: { createdBy: true },
    })
    return event?.createdBy ?? null
  }
  const [call] = await db
    .select({ senderId: messages.senderId })
    .from(messages)
    .where(and(eq(messages.organizationId, organizationId), eq(messages.kind, "call"), sql`${messages.meta}->>'roomName' = ${roomName}`))
    .orderBy(desc(messages.createdAt))
    .limit(1)
  if (call) return call.senderId
  if (room.kind !== "instant") return null
  const [first] = await db
    .select({ userId: meetingParticipants.userId })
    .from(meetingParticipants)
    .where(and(eq(meetingParticipants.roomName, roomName), eq(meetingParticipants.organizationId, organizationId)))
    .orderBy(asc(meetingParticipants.createdAt))
    .limit(1)
  return first?.userId ?? null
}

/** When each room's call was last ended */
export async function endedRooms(roomNames: string[]): Promise<Map<string, string>> {
  if (roomNames.length === 0) return new Map()
  // tenancy: guests ask without a workspace, and a room name belongs to only one
  const rows = await db
    .select({ roomName: endedCalls.roomName, endedAt: endedCalls.endedAt })
    .from(endedCalls)
    .where(inArray(endedCalls.roomName, roomNames))
  return new Map(rows.map((row) => [row.roomName, row.endedAt]))
}

/** Scheduled and one-to-one rooms are reused, by the next occurrence or the next call, so only meet-now and group links stay dead */
export async function isEnded(roomName: string): Promise<boolean> {
  return roomKind(roomName).kind === "instant" && (await endedRooms([roomName])).has(roomName)
}

export async function endCall(organizationId: string, roomName: string, userId: string, name: string): Promise<void> {
  await db
    .insert(endedCalls)
    .values({ roomName, organizationId, endedBy: userId })
    .onConflictDoUpdate({ target: endedCalls.roomName, set: { endedBy: userId, endedAt: sql`now()` } })
  const notice = new TextEncoder().encode(JSON.stringify({ type: "ended", by: name }))
  await withTimeout(roomService.sendData(roomName, notice, DataPacket_Kind.RELIABLE, { topic: ENDED_TOPIC }), LIVEKIT_TIMEOUT_MS).catch(
    () => {},
  )
  await withTimeout(roomService.deleteRoom(roomName), LIVEKIT_TIMEOUT_MS).catch(() => {})
}
