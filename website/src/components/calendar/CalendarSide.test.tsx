import { describe, expect, it, vi } from "vitest"
import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { MemoryRouter } from "react-router"

const meetNow = vi.hoisted(() => vi.fn(async () => {}))
vi.mock("@/lib/meetNow", () => ({ meetNow }))
vi.mock("@/lib/calendarStore", () => ({ useCalendarRange: () => ({ events: [] }) }))

import { CalendarSide } from "./CalendarSide"

const day = new Date(2026, 11, 28)

function renderSide(onNewMeeting = () => {}) {
  return render(
    <MemoryRouter>
      <CalendarSide
        date={day}
        today={day}
        month={day}
        onMonthChange={() => {}}
        onSelectDay={() => {}}
        rangeStart={null}
        rangeEnd={null}
        hidden={new Set()}
        onToggleType={() => {}}
        team={[]}
        unshared={[]}
        excludeIds={[]}
        onAddPerson={() => {}}
        onTogglePerson={() => {}}
        onRemovePerson={() => {}}
        onCreate={() => {}}
        onNewMeeting={onNewMeeting}
      />
    </MemoryRouter>,
  )
}

describe("CalendarSide", () => {
  it("offers scheduling a meeting or starting one now from New meeting", async () => {
    const schedule = vi.fn()
    const { container } = renderSide(schedule)
    await userEvent.click(screen.getByRole("button", { name: /New meeting/ }))
    // The side column scrolls and clips, so the choices render outside it
    expect(container.contains(screen.getByRole("dialog", { name: "New meeting" }))).toBe(false)
    await userEvent.click(screen.getByRole("button", { name: /Schedule meeting/ }))
    expect(schedule).toHaveBeenCalledOnce()
    expect(screen.queryByRole("dialog")).toBeNull()

    await userEvent.click(screen.getByRole("button", { name: /New meeting/ }))
    const start = screen.getByRole("button", { name: /Start now/ })
    expect(start.getAttribute("aria-keyshortcuts")).toBe("s")
    expect(start.textContent).toContain("Copies a link to share")
    await userEvent.click(start)
    expect(meetNow).toHaveBeenCalledOnce()
  })
})
