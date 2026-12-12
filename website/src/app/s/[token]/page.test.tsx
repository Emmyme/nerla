// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { MemoryRouter, Route, Routes } from "react-router"
import PublicLink from "./page"
import { publicLinksAPI, type PublicListing } from "@/lib/api/fileSharing"

vi.mock("@/lib/api/fileSharing", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/fileSharing")>()
  return { ...actual, publicLinksAPI: { ...actual.publicLinksAPI, view: vi.fn() } }
})

const entry = (name: string, mimeType: string) => ({ id: `id-${name}`, name, mimeType, size: 1000 })
const listing = (kind: PublicListing["kind"], files: PublicListing["files"]): PublicListing => ({
  kind,
  name: kind === "file" ? files[0]!.name : "Shared",
  files,
  folders: [],
  nextCursor: null,
})

const show = (value: PublicListing) => {
  vi.mocked(publicLinksAPI.view).mockResolvedValue(value)
  render(
    <MemoryRouter initialEntries={["/s/abc"]}>
      <Routes>
        <Route path="/s/:token" element={<PublicLink />} />
      </Routes>
    </MemoryRouter>,
  )
}

describe("the share page", () => {
  beforeEach(() => {
    URL.createObjectURL = vi.fn(() => "blob:shared")
    URL.revokeObjectURL = vi.fn()
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, status: 200, blob: () => Promise.resolve(new Blob(["x"])) }))
  })
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
    vi.clearAllMocks()
  })

  it("a single shared image shows itself on the page", async () => {
    show(listing("file", [entry("photo.png", "image/png")]))
    expect(await screen.findByRole("heading", { name: "photo.png" })).toBeTruthy()
    expect(screen.getByRole("link", { name: "Download" }).getAttribute("href")).toBe(publicLinksAPI.downloadUrl("abc", "id-photo.png"))
    expect((await screen.findByRole("img", { name: "photo.png" })).getAttribute("src")).toBe("blob:shared")
  })

  it.each([
    ["notes.zip", "application/zip"],
    ["logo.svg", "image/svg+xml"],
    ["logo.svg", "application/octet-stream"],
  ])("a single file that can't preview shows only the download: %s", async (name, mimeType) => {
    show(listing("file", [entry(name, mimeType)]))
    expect(await screen.findByRole("link", { name: "Download" })).toBeTruthy()
    expect(screen.queryByRole("img", { name })).toBeNull()
    expect(screen.queryByText("Loading preview")).toBeNull()
    expect(fetch).not.toHaveBeenCalled()
  })

  it("a shared video loads only after Play is pressed", async () => {
    show(listing("file", [entry("clip.mp4", "video/mp4")]))
    fireEvent.click(await screen.findByRole("button", { name: "Play" }))
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1))
    expect(screen.queryByRole("button", { name: "Play" })).toBeNull()
  })

  it("a shared video does not fetch before Play", async () => {
    show(listing("file", [entry("clip.mp4", "video/mp4")]))
    expect(await screen.findByRole("button", { name: "Play" })).toBeTruthy()
    expect(fetch).not.toHaveBeenCalled()
  })

  it("a file in a shared folder opens the preview window", async () => {
    show(listing("folder", [entry("photo.png", "image/png")]))
    fireEvent.click(await screen.findByRole("button", { name: "photo.png" }))
    expect(await screen.findByRole("dialog", { name: "photo.png" })).toBeTruthy()
    expect(screen.getByRole("link", { name: "Download photo.png", hidden: true }).getAttribute("href")).toBe(
      publicLinksAPI.downloadUrl("abc", "id-photo.png"),
    )
  })

  it("a link turned off while its file shows says the link is gone", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 404 }))
    show(listing("file", [entry("photo.png", "image/png")]))
    expect(await screen.findByText("This link has expired or was turned off.")).toBeTruthy()
  })

  it("a file removed from a shared folder says so in the preview, and the folder stays", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 404 }))
    show(listing("folder", [entry("photo.png", "image/png")]))
    fireEvent.click(await screen.findByRole("button", { name: "photo.png" }))
    expect(await screen.findByText("This file was removed.")).toBeTruthy()
    expect(screen.queryByText("This link has expired or was turned off.")).toBeNull()
  })

  it("an expired unlock goes back to the password form", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 401 }))
    show(listing("file", [entry("photo.png", "image/png")]))
    expect(await screen.findByText("This link is protected")).toBeTruthy()
  })

  it("an expired unlock while the folder preview is open closes it and asks for the password", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 401 }))
    show(listing("folder", [entry("photo.png", "image/png")]))
    fireEvent.click(await screen.findByRole("button", { name: "photo.png" }))
    expect(await screen.findByText("This link is protected")).toBeTruthy()
    expect(screen.queryByRole("dialog")).toBeNull()
  })
})
