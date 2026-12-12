import { Download } from "@/components/icons"
import { LoadingSpinner } from "@/components/ui/spinner"
import { FILE_GONE, fileIcon } from "@/components/tasks/AttachmentPreview"
import { Button } from "@/components/ui/button"
import type { PreviewFile } from "./FilePreviewDialog"
import { fileKind, typeKind } from "./fileKinds"
import type { useFilePreview } from "./useFilePreview"

function Message({ file, text, onDownload }: { file: PreviewFile; text: string; onDownload: () => void }) {
  const Icon = fileIcon(file.name, fileKind(file))
  return (
    <div className="flex flex-col items-center gap-3 px-6 py-14 text-center">
      <span className="flex size-[3rem] items-center justify-center rounded-lg bg-app-sunk text-muted-foreground">
        <Icon aria-hidden="true" className="size-[1.5rem]" />
      </span>
      <p className="text-body text-muted-foreground">{text}</p>
      <Button type="button" variant="sky" onClick={onDownload}>
        <Download aria-hidden="true" className="size-[1rem]" />
        Download
      </Button>
    </div>
  )
}

export function FilePreviewBody({ file, preview }: { file: PreviewFile; preview: ReturnType<typeof useFilePreview> }) {
  const { kind, url, download, setBroken } = preview
  if (preview.missing) {
    return (
      <div role="alert" className="px-6 py-14 text-center text-body text-muted-foreground">
        {FILE_GONE}
      </div>
    )
  }
  if (kind === "none") {
    return (
      <Message
        file={file}
        text={typeKind(file.mimeType, file.name) === "none" ? "This file type can't be previewed." : "Too large to preview."}
        onDownload={download}
      />
    )
  }
  if (preview.noViewer) return <Message file={file} text="This browser can't show PDFs here." onDownload={download} />
  if (preview.failed) return <Message file={file} text="Couldn't load the preview." onDownload={download} />
  if (!url) {
    return (
      <div role="status" className="flex items-center justify-center gap-2 py-20 text-ui text-muted-foreground">
        <LoadingSpinner size="lg" aria-hidden="true" />
        Loading preview
      </div>
    )
  }
  if (kind === "image") {
    return (
      <div className="flex items-center justify-center bg-app-sunk p-4">
        <img src={url} alt={file.altText || file.name} onError={() => setBroken(true)} className="max-h-[70vh] max-w-full object-contain" />
      </div>
    )
  }
  if (kind === "pdf") {
    return (
      <object data={url} type="application/pdf" aria-label={file.name} className="h-[75vh] w-full">
        <Message file={file} text="This browser can't show PDFs here." onDownload={download} />
      </object>
    )
  }
  if (kind === "video") {
    return (
      <div className="flex justify-center bg-app-sunk">
        <video src={url} controls onError={() => setBroken(true)} aria-label={file.name} className="max-h-[70vh] max-w-full" />
      </div>
    )
  }
  if (kind === "audio") {
    return (
      <div className="px-6 py-10">
        <audio src={url} controls onError={() => setBroken(true)} aria-label={file.name} className="w-full" />
      </div>
    )
  }
  return (
    <pre className="max-h-[70vh] overflow-auto bg-app-sunk p-4 font-mono text-ui break-words whitespace-pre-wrap text-foreground">
      {preview.text}
    </pre>
  )
}
