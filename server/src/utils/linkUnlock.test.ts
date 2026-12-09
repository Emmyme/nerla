import { describe, expect, it } from "vitest"
import { isLinkUnlocked, signLinkUnlock } from "./linkUnlock"

process.env.JWT_SECRET ||= "nerla-test-secret-that-is-long-enough-0123456789"

const now = new Date("2026-01-01T00:00:00Z")
const later = (hours: number) => new Date(now.getTime() + hours * 3600_000)

describe("link unlock cookie", () => {
  it("unlocks its own link and no other", () => {
    const value = signLinkUnlock("link-1", null, now)
    expect(isLinkUnlocked(value, "link-1", later(1))).toBe(true)
    expect(isLinkUnlocked(value, "link-2", later(1))).toBe(false)
    expect(isLinkUnlocked(value.replace("link-1", "link-2"), "link-2", later(1))).toBe(false)
  })

  it("lasts 12 hours", () => {
    const value = signLinkUnlock("link-1", null, now)
    expect(isLinkUnlocked(value, "link-1", later(11))).toBe(true)
    expect(isLinkUnlocked(value, "link-1", later(13))).toBe(false)
  })

  it("ends with the link's expiry when that is sooner", () => {
    const value = signLinkUnlock("link-1", later(2).toISOString(), now)
    expect(isLinkUnlocked(value, "link-1", later(1))).toBe(true)
    expect(isLinkUnlocked(value, "link-1", later(3))).toBe(false)
  })

  it("rejects a changed, malformed or missing value", () => {
    const value = signLinkUnlock("link-1", null, now)
    const last = value.slice(-1)
    expect(isLinkUnlocked(value.slice(0, -1) + (last === "A" ? "B" : "A"), "link-1", now)).toBe(false)
    expect(isLinkUnlocked(value.slice(0, -2), "link-1", now)).toBe(false)
    const [id, , mac] = value.split(".")
    expect(isLinkUnlocked(`${id}.${later(48).getTime()}.${mac}`, "link-1", later(13))).toBe(false)
    expect(isLinkUnlocked("link-1.abc.sig", "link-1", now)).toBe(false)
    expect(isLinkUnlocked("junk", "link-1", now)).toBe(false)
    expect(isLinkUnlocked(undefined, "link-1", now)).toBe(false)
  })
})
