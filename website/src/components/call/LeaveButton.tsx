import { useState } from "react"
import * as Dialog from "@radix-ui/react-dialog"
import { toast } from "sonner"
import { PhoneDisconnect } from "@/components/icons"
import { POPOVER_SURFACE, useAnchoredPosition } from "@/components/ui/anchored-popover"
import { Button } from "@/components/ui/button"
import { usePortalContainer } from "@/components/ui/portal-container"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { cn, keepToasts } from "@/lib/utils"
import { CALL_FOCUS, useNoHover } from "./CallIconButton"
import { CALL_TOASTER } from "./incoming"

const LEAVE =
  "inline-flex h-11 min-w-11 shrink-0 cursor-pointer items-center justify-center gap-2 rounded-full bg-app-text px-3 text-ui font-medium text-app-bg transition-colors duration-150 hover:bg-app-text/85 sm:ml-1 sm:px-5 [&_svg]:size-5"

export function LeaveButton({ onLeave, onEndCall }: { onLeave: () => void; onEndCall?: () => Promise<void> }) {
  const touch = useNoHover()
  const [open, setOpen] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const { anchorRef, contentRef, style } = useAnchoredPosition(open)
  const container = usePortalContainer()

  const button = (
    <button ref={anchorRef} type="button" onClick={onEndCall ? undefined : onLeave} className={cn(LEAVE, CALL_FOCUS)}>
      <PhoneDisconnect aria-hidden="true" weight="fill" />
      <span className="max-sm:sr-only">Leave</span>
    </button>
  )

  const endCall = async () => {
    setBusy(true)
    try {
      await onEndCall?.()
    } catch {
      toast.error("Couldn't end the call. Try again.", { toasterId: CALL_TOASTER })
      setBusy(false)
    }
  }

  const trigger = onEndCall ? (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (!next) setConfirming(false)
      }}
      modal={false}
    >
      <Dialog.Trigger asChild>{button}</Dialog.Trigger>
      <Dialog.Portal container={container}>
        <Dialog.Content
          onInteractOutside={keepToasts}
          ref={contentRef}
          style={style}
          aria-describedby={undefined}
          className={cn("fixed z-50 flex w-[min(16rem,calc(100vw-1rem))] flex-col gap-2 p-3", POPOVER_SURFACE)}
        >
          <Dialog.Title className="sr-only">Leave or end the call</Dialog.Title>
          {confirming ? (
            <>
              <p className="text-ui text-foreground">End the call for everyone? Everyone in it is disconnected.</p>
              <div className="flex justify-end gap-2">
                <Button variant="ghost" onClick={() => setConfirming(false)} disabled={busy} autoFocus>
                  Cancel
                </Button>
                <Button variant="destructive" onClick={() => void endCall()} disabled={busy}>
                  End call
                </Button>
              </div>
            </>
          ) : (
            <>
              <Button variant="ghost" className="justify-start" onClick={onLeave}>
                Leave call
              </Button>
              <Button variant="destructive" className="justify-start" onClick={() => setConfirming(true)}>
                End call for everyone
              </Button>
            </>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  ) : (
    button
  )

  if (touch || onEndCall) return trigger
  return (
    <Tooltip>
      <TooltipTrigger asChild>{trigger}</TooltipTrigger>
      <TooltipContent side="top">Leave call</TooltipContent>
    </Tooltip>
  )
}
