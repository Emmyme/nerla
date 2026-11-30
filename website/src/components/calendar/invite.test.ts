import { describe, expect, it } from "vitest"
import { meetingInvite } from "./invite"

const LINK = "https://nerla.example.com/join/ev-1"
const timed = { starts_at: "2026-12-02T13:00:00Z", ends_at: "2026-12-02T14:00:00Z", all_day: false }

describe("meetingInvite", () => {
  it("names the time with its zone and carries the body into the mailto link", () => {
    const invite = meetingInvite(timed, "Design review", LINK, "Europe/Stockholm")!
    expect(invite.subject).toBe("Invitation: Design review, Wednesday 2 December 2026, 14:00 to 15:00 (Europe/Stockholm)")
    expect(invite.body).toContain(`Join the call: ${LINK}`)
    expect(decodeURIComponent(invite.mailto.split("&body=")[1])).toBe(invite.body)
  })

  it("names an all-day event by its dates", () => {
    const allDay = { starts_at: "2026-12-24", ends_at: "2026-12-26", all_day: true }
    expect(meetingInvite(allDay, "Holiday", LINK)!.subject).toBe("Invitation: Holiday, 24 to 25 December 2026, all day")
    expect(meetingInvite({ ...allDay, ends_at: null }, "Offsite", LINK)!.subject).toBe(
      "Invitation: Offsite, Thursday 24 December 2026, all day",
    )
  })

  it("has nothing to send without a start", () => {
    expect(meetingInvite({ ...timed, starts_at: null }, "Call", LINK)).toBeNull()
  })
})
