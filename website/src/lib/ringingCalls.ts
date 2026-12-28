import { useEffect, useSyncExternalStore } from "react"

// Calls ringing in this window that no chat message stands for, such as a meet-now or a meeting invite
let ringing = 0
const listeners = new Set<() => void>()

function set(count: number) {
  ringing = count
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function useShowRinging(count: number) {
  useEffect(() => {
    set(count)
    return () => set(0)
  }, [count])
}

export function useRingingCount(): number {
  return useSyncExternalStore(
    subscribe,
    () => ringing,
    () => 0,
  )
}
