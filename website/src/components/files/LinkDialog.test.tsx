import { describe, it, expect, vi, beforeEach } from "vitest"
import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { LinkDialog } from "./LinkDialog"
import { fileSharingAPI, type FileShareLink } from "@/lib/api/fileSharing"
import type { RowItem } from "./FileRowMenu"

vi.mock("@/lib/api/fileSharing", () => ({
  fileSharingAPI: { links: vi.fn(), createLink: vi.fn(), turnOffLink: vi.fn() },
}))

const row = { kind: "file", item: { id: "f1", name: "plan.pdf", can: ["link"] } } as unknown as RowItem
const link = (hasPassword: boolean): FileShareLink => ({
  id: "l1",
  url: "http://x/s/t",
  expiresAt: null,
  downloadCount: 0,
  createdAt: "2026-12-01T10:00:00Z",
  hasPassword,
})

describe("LinkDialog passwords", () => {
  beforeEach(() => {
    vi.mocked(fileSharingAPI.links).mockResolvedValue([])
    vi.mocked(fileSharingAPI.createLink).mockResolvedValue(link(true))
  })

  it("asks for a password of 6 characters before it creates a protected link", async () => {
    const user = userEvent.setup()
    render(<LinkDialog row={row} onClose={() => {}} />)
    expect(screen.queryByLabelText("Password")).not.toBeInTheDocument()
    await user.click(screen.getByLabelText("Require a password"))
    const create = screen.getByRole("button", { name: "Create link" })
    await user.type(screen.getByLabelText("Password"), "12345")
    expect(create).toBeDisabled()
    await user.type(screen.getByLabelText("Password"), "6")
    expect(create).toBeEnabled()
    await user.clear(screen.getByLabelText("Password"))
    expect(screen.getByText("Anyone with the link and the password can view and download this.")).toBeInTheDocument()
    await user.type(screen.getByLabelText("Password"), "test-password{Enter}")
    expect(fileSharingAPI.createLink).toHaveBeenCalledWith("file", "f1", "7d", "test-password")
  })

  it("marks a protected link in the list", async () => {
    vi.mocked(fileSharingAPI.links).mockResolvedValue([link(true)])
    render(<LinkDialog row={row} onClose={() => {}} />)
    await waitFor(() => expect(screen.getByText("Password")).toBeInTheDocument())
  })
})
