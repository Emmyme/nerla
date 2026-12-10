import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { createTryCounter } from "./tryCounter"

describe("createTryCounter", () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(10_000)
  })
  afterEach(() => vi.useRealTimers())

  it("takes up to max tries, then gives when they come back", () => {
    const tries = createTryCounter({ max: 2, windowMs: 1000, kept: 10 })
    expect(tries.take("a")).toBe(true)
    vi.advanceTimersByTime(300)
    expect(tries.take("a")).toBe(true)
    expect(tries.take("a")).toMatchObject({ until: 11_000 })
  })

  it("starts again after the window", () => {
    const tries = createTryCounter({ max: 1, windowMs: 1000, kept: 10 })
    tries.take("a")
    expect(tries.take("a")).not.toBe(true)
    vi.advanceTimersByTime(1000)
    expect(tries.take("a")).toBe(true)
  })

  it("giveBack returns one try", () => {
    const tries = createTryCounter({ max: 1, windowMs: 1000, kept: 10 })
    tries.take("a")
    tries.giveBack("a")
    expect(tries.take("a")).toBe(true)
    tries.giveBack("a")
    tries.giveBack("a")
    tries.giveBack("missing")
    expect(tries.take("a")).toBe(true)
    expect(tries.take("a")).not.toBe(true)
  })

  it("clear forgets the key", () => {
    const tries = createTryCounter({ max: 1, windowMs: 1000, kept: 10 })
    tries.take("a")
    tries.clear("a")
    expect(tries.take("a")).toBe(true)
  })

  it("keeps at most kept keys", () => {
    const tries = createTryCounter({ max: 1, windowMs: 1000, kept: 2 })
    tries.take("a")
    tries.take("b")
    tries.take("c")
    expect(tries.take("a")).toBe(true)
    expect(tries.take("c")).not.toBe(true)
  })
})
