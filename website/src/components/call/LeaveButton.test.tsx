import { describe, expect, it, vi } from "vitest"
import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { TooltipProvider } from "@/components/ui/tooltip"
import { LeaveButton } from "./LeaveButton"

const renderButton = (props: Parameters<typeof LeaveButton>[0]) =>
  render(
    <TooltipProvider>
      <LeaveButton {...props} />
    </TooltipProvider>,
  )

describe("LeaveButton", () => {
  it("just leaves for anyone who didn't start the call", async () => {
    const onLeave = vi.fn()
    renderButton({ onLeave })
    await userEvent.click(screen.getByRole("button", { name: /leave/i }))
    expect(onLeave).toHaveBeenCalledOnce()
    expect(screen.queryByText("End call for everyone")).toBeNull()
  })

  it("lets the starter end the call for everyone after confirming", async () => {
    const onLeave = vi.fn()
    const onEndCall = vi.fn(async () => {})
    renderButton({ onLeave, onEndCall })
    await userEvent.click(screen.getByRole("button", { name: /leave/i }))
    await userEvent.click(screen.getByRole("button", { name: "End call for everyone" }))
    expect(onEndCall).not.toHaveBeenCalled()
    expect(screen.getByRole("button", { name: "Cancel" })).toHaveFocus()
    await userEvent.click(screen.getByRole("button", { name: "End call" }))
    await waitFor(() => expect(onEndCall).toHaveBeenCalledOnce())
    expect(onLeave).not.toHaveBeenCalled()
  })

  it("still offers a plain leave to the starter", async () => {
    const onLeave = vi.fn()
    renderButton({ onLeave, onEndCall: vi.fn(async () => {}) })
    await userEvent.click(screen.getByRole("button", { name: /leave/i }))
    await userEvent.click(screen.getByRole("button", { name: "Leave call" }))
    expect(onLeave).toHaveBeenCalledOnce()
  })
})
