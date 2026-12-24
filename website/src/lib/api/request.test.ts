import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { afterEach, describe, expect, it, vi } from "vitest"
import { noticeReadOnly, PROJECT_READ_ONLY_EVENT, request } from "./request"

const stored = vi.hoisted(() => ({ token: null as string | null }))
vi.mock("@/lib/authToken", () => ({
  getToken: async () => stored.token,
  setToken: async (token: string) => void (stored.token = token),
  removeToken: async () => void (stored.token = null),
}))

const helpers = readFileSync(resolve(__dirname, "../../../../server/src/routes/helpers.ts"), "utf8")
const serverRefusal = helpers.match(/export const READ_ONLY = \{ error: "([^"]+)" \}/)?.[1]

afterEach(() => {
  vi.unstubAllGlobals()
})

describe("noticeReadOnly", () => {
  it("recognises the server's read-only refusal text", () => {
    expect(serverRefusal).toBeTruthy()
    const page = new EventTarget()
    const heard = vi.fn()
    page.addEventListener(PROJECT_READ_ONLY_EVENT, heard)
    vi.stubGlobal("window", page)
    noticeReadOnly(403, { error: serverRefusal })
    expect(heard).toHaveBeenCalledOnce()
  })
})

describe("a renewed session", () => {
  const answer = (onFetch = () => {}) =>
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        onFetch()
        return new Response("{}", { headers: { "X-Nerla-Token": "renewed", "Content-Type": "application/json" } })
      }),
    )

  it("replaces the desktop app's stored token", async () => {
    stored.token = "old"
    answer()
    await request("/auth/me")
    expect(stored.token).toBe("renewed")
  })

  it("is dropped when the app signed out while the request was out", async () => {
    stored.token = "old"
    answer(() => void (stored.token = null))
    await request("/auth/me")
    expect(stored.token).toBeNull()
  })
})
