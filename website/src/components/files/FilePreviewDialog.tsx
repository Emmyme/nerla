import { useEffect, useLayoutEffect, useRef } from "react"
import * as Dialog from "@radix-ui/react-dialog"
import { Download, X } from "@/components/icons"
import { Button } from "@/components/ui/button"
import { takeMenuOpener } from "@/lib/dialogOpener"
import { FADE_MOTION } from "@/lib/motion"
import { keepToasts } from "@/lib/utils"
import { formatFileSize } from "./fileKinds"
import { FilePreviewBody } from "./FilePreviewBody"
import { useFilePreview, type PreviewSource } from "./useFilePreview"

/** What a preview needs, from a Files row, a task attachment or a chat message */
export type PreviewFile = {
  id: string
  name: string
  size: number
  mimeType: string | null
  altText?: string | null
}

/** Opens a file in Nerla when its type and size allow it, and offers the download either way */
export function FilePreviewDialog({
  file,
  onClose,
  onMissing,
  source,
}: {
  file: PreviewFile | null
  onClose: () => void
  /** The file answered 404, so whatever showed it can say it was removed */
  onMissing?: (id: string) => void
  /** Reads the file from a shared link instead of the workspace */
  source?: PreviewSource
}) {
  const preview = useFilePreview(file, source)
  const { kind, noViewer, failed, missing, download } = preview

  // Opened from a row's menu, focus goes back to that menu's button
  const opener = useRef<HTMLElement | null>(null)
  const open = file !== null
  useLayoutEffect(() => {
    if (open) opener.current = takeMenuOpener()
  }, [open])
  const restoreFocus = (event: Event) => {
    const target = opener.current
    opener.current = null
    if (!target?.isConnected) return
    event.preventDefault()
    target.focus()
  }

  const reportMissing = useRef(onMissing)
  reportMissing.current = onMissing
  const fileId = file?.id
  useEffect(() => {
    if (missing && fileId) reportMissing.current?.(fileId)
  }, [missing, fileId])

  return (
    <Dialog.Root open={open} onOpenChange={(next) => !next && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className={`fixed inset-0 z-50 bg-app-scrim ${FADE_MOTION}`} />
        <Dialog.Content
          onInteractOutside={keepToasts}
          onCloseAutoFocus={restoreFocus}
          aria-modal="true"
          aria-describedby={undefined}
          className="modal-content-in fixed top-1/2 left-1/2 z-50 flex max-h-[92vh] w-[calc(100%-2rem)] max-w-[60rem] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-xl border border-border bg-card shadow-[var(--shadow-popover)]"
        >
          <div className="flex items-center gap-3 border-b border-border py-2.5 pr-2.5 pl-5">
            <div className="flex min-w-0 flex-1 flex-col">
              <Dialog.Title className="truncate text-body font-semibold text-foreground">{file?.name ?? "File"}</Dialog.Title>
              {file && <span className="text-caption text-muted-foreground tabular-nums">{formatFileSize(file.size)}</span>}
            </div>
            {preview.downloadFailed && (
              <p role="alert" className="text-ui text-app-berry-text">
                Couldn't download the file.
              </p>
            )}
            {kind !== "none" && !noViewer && !failed && !missing && (
              <Button type="button" variant="ghost" size="sm" onClick={download}>
                <Download aria-hidden="true" className="size-[1rem]" />
                Download
              </Button>
            )}
            <Dialog.Close asChild>
              <Button type="button" variant="ghost" size="icon" aria-label="Close preview">
                <X aria-hidden="true" className="size-[1.1rem] text-muted-foreground" />
              </Button>
            </Dialog.Close>
          </div>
          <div className="min-h-0 flex-1 overflow-auto">{file && <FilePreviewBody file={file} preview={preview} />}</div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
