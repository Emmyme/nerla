// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { cleanup, render, screen, waitFor } from "@testing-library/react"
import { FilePreviewBody } from "./FilePreviewBody"
import { useFilePreview, type PreviewSource } from "./useFilePreview"
import type { PreviewFile } from "./FilePreviewDialog"

const file: PreviewFile = { id: "file-1", name: "photo.png", size: 1000, mimeType: "image/png" }

function Harness({ source }: { source: PreviewSource }) {
  const preview = useFilePreview(file, source)
  return <FilePreviewBody file={file} preview={preview} />
}

const answer = (status: number) => vi.fn().mockResolvedValue({ ok: status < 400, status, blob: () => Promise.resolve(new Blob(["x"])) })

describe("useFilePreview with a shared link", () => {
  const onLocked = vi.fn()
  const onGone = vi.fn()
  const revoke = vi.fn()

  beforeEach(() => {
    URL.createObjectURL = vi.fn(() => "blob:shared")
    URL.revokeObjectURL = revoke
  })
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
    vi.clearAllMocks()
  })

  it("a shared image loads from the public link", async () => {
    const fetchMock = answer(200)
    vi.stubGlobal("fetch", fetchMock)
    render(<Harness source={{ token: "abc", onLocked, onGone }} />)
    const img = await screen.findByRole("img", { name: "photo.png" })
    expect(img.getAttribute("src")).toBe("blob:shared")
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining("/public/links/abc/files/file-1/download?preview=1"),
      expect.objectContaining({ credentials: "include" }),
    )
  })

  it("a 401 calls onLocked", async () => {
    vi.stubGlobal("fetch", answer(401))
    render(<Harness source={{ token: "abc", onLocked, onGone }} />)
    await waitFor(() => expect(onLocked).toHaveBeenCalledTimes(1))
  })

  it("a 404 calls onGone", async () => {
    vi.stubGlobal("fetch", answer(404))
    render(<Harness source={{ token: "abc", onLocked, onGone }} />)
    await waitFor(() => expect(onGone).toHaveBeenCalledTimes(1))
  })

  it("a 500 shows the preview could not load, with a Download button", async () => {
    vi.stubGlobal("fetch", answer(500))
    render(<Harness source={{ token: "abc", onLocked, onGone }} />)
    expect(await screen.findByText("Couldn't load the preview.")).toBeTruthy()
    expect(screen.getByRole("button", { name: "Download" })).toBeTruthy()
  })

  it("the blob URL is revoked when the preview closes", async () => {
    vi.stubGlobal("fetch", answer(200))
    const { unmount } = render(<Harness source={{ token: "abc", onLocked, onGone }} />)
    await screen.findByRole("img")
    unmount()
    expect(revoke).toHaveBeenCalledWith("blob:shared")
  })
})
