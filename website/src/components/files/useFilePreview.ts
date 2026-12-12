import { useEffect, useRef, useState } from "react"
import { downloadAttachment, isMissing } from "@/components/tasks/AttachmentPreview"
import { leaseBlobUrl } from "@/lib/blobCache"
import { publicLinksAPI } from "@/lib/api/fileSharing"
import { ApiError } from "@/lib/api/request"
import { previewKind, type PreviewKind } from "./fileKinds"
import type { PreviewFile } from "./FilePreviewDialog"

/** A public share link the file is read from, with what to do when its password unlock is missing or the link is gone */
export type PreviewSource = { token: string; onLocked: () => void; onGone?: () => void }

type Loaded = { id: string; url: string | null; text: string | null; failed: boolean; missing: boolean }

const idle = (id: string | null): Loaded => ({ id: id ?? "", url: null, text: null, failed: false, missing: false })

async function fetchShared(token: string, id: string, signal: AbortSignal) {
  const res = await fetch(`${publicLinksAPI.downloadUrl(token, id)}?preview=1`, { credentials: "include", signal })
  if (!res.ok) throw new ApiError(res.status, {})
  return res.blob()
}

function useLoadedFile(id: string | null, kind: PreviewKind, source?: PreviewSource): Loaded {
  const [state, setState] = useState<Loaded>(idle(id))
  const onLocked = useRef(source?.onLocked)
  onLocked.current = source?.onLocked
  const onGone = useRef(source?.onGone)
  onGone.current = source?.onGone
  const token = source?.token
  useEffect(() => {
    if (!id || kind === "none") return
    let active = true
    let release = () => {}
    const fail = (err: unknown) => {
      if (active) setState({ ...idle(id), failed: true, missing: isMissing(err) })
    }
    if (token === undefined) {
      // The preview the user opened goes ahead of every thumbnail waiting to load
      const lease = leaseBlobUrl(id, { urgent: true })
      release = lease.release
      lease.url
        .then(async (url) => {
          // A blob URL reads locally, so the text costs no second download
          const text = kind === "text" ? await (await fetch(url)).text() : null
          if (active) setState({ id, url, text, failed: false, missing: false })
        })
        .catch(fail)
    } else {
      const controller = new AbortController()
      fetchShared(token, id, controller.signal)
        .then(async (blob) => {
          const text = kind === "text" ? await blob.text() : null
          if (!active) return
          const url = URL.createObjectURL(blob)
          release = () => URL.revokeObjectURL(url)
          setState({ id, url, text, failed: false, missing: false })
        })
        .catch((err: unknown) => {
          if (err instanceof ApiError && err.status === 401) {
            if (active) onLocked.current?.()
          } else if (err instanceof ApiError && err.status === 404 && onGone.current) {
            if (active) onGone.current()
          } else fail(err)
        })
      release = () => controller.abort()
    }
    return () => {
      active = false
      release()
    }
  }, [id, kind, token])
  return state.id === id ? state : idle(id)
}

/** Loads a file for preview from the workspace, or from a shared link when given its source */
export function useFilePreview(file: PreviewFile | null, source?: PreviewSource) {
  const kind = file ? previewKind(file.mimeType, file.size, file.name) : "none"
  // A browser without a PDF viewer gets the download straight away, with nothing fetched first
  const noViewer = kind === "pdf" && typeof navigator !== "undefined" && navigator.pdfViewerEnabled === false
  const blob = useLoadedFile(file?.id ?? null, noViewer ? "none" : kind, source)
  const [broken, setBroken] = useState(false)
  const [downloadFailed, setDownloadFailed] = useState(false)
  const [gone, setGone] = useState(false)

  useEffect(() => {
    setBroken(false)
    setDownloadFailed(false)
    setGone(false)
  }, [file?.id])

  const download = () => {
    if (!file) return
    setDownloadFailed(false)
    if (source && !blob.url) {
      window.location.assign(publicLinksAPI.downloadUrl(source.token, file.id))
      return
    }
    downloadAttachment({ id: file.id, file_name: file.name }, blob.url).catch((err: unknown) => {
      if (isMissing(err)) setGone(true)
      else setDownloadFailed(true)
    })
  }

  return {
    kind,
    noViewer,
    url: blob.url,
    text: blob.text,
    failed: blob.failed || broken,
    missing: blob.missing || gone,
    setBroken,
    download,
    downloadFailed,
  }
}
