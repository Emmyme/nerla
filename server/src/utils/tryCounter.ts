/** Counts tries per key in a window. `take` before the check, so tries sent all at once still count */
export function createTryCounter({ max, windowMs, kept }: { max: number; windowMs: number; kept: number }) {
  // shortcut: counts sit in this process's memory like the other limits. Past `kept` keys the expired go first, then the oldest
  const counts = new Map<string, { count: number; until: number }>()

  return {
    /** Takes one try for this key. When none are left it gives when they come back */
    take(key: string): { until: number } | true {
      const now = Date.now()
      const live = counts.get(key)
      const entry = live && live.until > now ? live : { count: 0, until: now + windowMs }
      if (entry.count >= max) return entry
      entry.count++
      counts.delete(key)
      counts.set(key, entry)
      if (counts.size > kept) {
        for (const [k, e] of counts) if (e.until <= now) counts.delete(k)
        if (counts.size > kept) counts.delete(counts.keys().next().value!)
      }
      return true
    },
    giveBack(key: string) {
      const entry = counts.get(key)
      if (entry && entry.count > 0) entry.count--
    },
    clear(key: string) {
      counts.delete(key)
    },
  }
}
