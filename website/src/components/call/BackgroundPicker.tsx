import { UserFocus } from "@/components/icons"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import {
  parseBackground,
  setCameraBackground,
  useBackgroundsSupported,
  useCameraBackground,
  type CameraBackground,
} from "./cameraBackground"

const BACKGROUNDS: { value: CameraBackground; label: string }[] = [
  { value: "none", label: "No background effect" },
  { value: "blur", label: "Blur" },
  { value: "blur-strong", label: "Strong blur" },
  { value: "cats", label: "Light cats" },
  { value: "cats-dark", label: "Dark cats" },
]

/** Hidden where the browser can't run a background */
export function BackgroundPicker({ labelled = false }: { labelled?: boolean }) {
  const supported = useBackgroundsSupported()
  const value = useCameraBackground()
  if (!supported) return null
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      {labelled && <p className="text-caption font-medium text-muted-foreground">Background</p>}
      <Select value={value} onValueChange={(next) => setCameraBackground(parseBackground(next))}>
        <SelectTrigger aria-label="Background" className="justify-start gap-2 text-left [&>svg:last-child]:ml-auto">
          <UserFocus aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {BACKGROUNDS.map((b) => (
            <SelectItem key={b.value} value={b.value}>
              {b.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}
