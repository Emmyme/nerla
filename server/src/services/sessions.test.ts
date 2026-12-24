import jwt from "@fastify/jwt"
import Fastify from "fastify"
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { TOKEN_PREFIX } from "../utils/tokenScopes"

const rows = vi.hoisted(() => ({ revoked: false, tokenVersion: 3, down: false }))

vi.mock("../db", async () => ({
  ...(await import("../db/schema")),
  db: {
    query: {
      tokenBlacklist: {
        findFirst: async () => (rows.down ? Promise.reject(new Error("down")) : rows.revoked ? { token: "t" } : undefined),
      },
      users: { findFirst: async () => ({ tokenVersion: rows.tokenVersion }) },
    },
  },
}))

import { renewedToken, signAuthToken, verifyAuthToken } from "./sessions"

const app = Fastify()
const user = { id: "u1", email: "ada@example.com", role: "member", tokenVersion: 3 }

beforeAll(async () => {
  await app.register(jwt, { secret: "a-test-secret-that-is-long-enough-for-hs256" })
  await app.ready()
})

afterAll(() => app.close())

beforeEach(() => Object.assign(rows, { revoked: false, tokenVersion: 3, down: false }))

describe("verifyAuthToken", () => {
  it("accepts a signed token while it is not revoked and its version is current", async () => {
    const token = signAuthToken(app, user)
    expect(await verifyAuthToken(app, token)).toMatchObject({ id: "u1", tv: 3 })
    rows.tokenVersion = 4
    expect(await verifyAuthToken(app, token)).toBeNull()
  })

  it("gives two sign-ins in the same second tokens of their own", () => {
    expect(signAuthToken(app, user)).not.toBe(signAuthToken(app, user))
  })

  it("refuses a signed-out token, and every token while the revocation list can't be read", async () => {
    const token = signAuthToken(app, user)
    rows.revoked = true
    expect(await verifyAuthToken(app, token)).toBeNull()
    rows.revoked = false
    rows.down = true
    expect(await verifyAuthToken(app, token)).toBeNull()
  })

  it("refuses an agent's access token, a changed token and one without a version", async () => {
    const token = signAuthToken(app, user)
    expect(await verifyAuthToken(app, `${TOKEN_PREFIX}abc`)).toBeNull()
    expect(await verifyAuthToken(app, `${token.slice(0, -2)}xx`)).toBeNull()
    const unversioned = { id: "u1", email: "ada@example.com", role: "member" } as Parameters<typeof app.jwt.sign>[0]
    expect(await verifyAuthToken(app, app.jwt.sign(unversioned))).toBeNull()
  })
})

describe("renewedToken", () => {
  const session = (ageSeconds: number) =>
    app.jwt.verify<Parameters<typeof renewedToken>[1]>(
      app.jwt.sign({ id: "u1", email: "ada@example.com", role: "member", tv: 3 }, { clockTimestamp: Date.now() - ageSeconds * 1000 }),
    )

  it("leaves a token under a day old alone", () => {
    expect(renewedToken(app, session(23 * 60 * 60))).toBeNull()
  })

  it("gives a day-old session a fresh token with the same user and version", async () => {
    const renewed = renewedToken(app, session(25 * 60 * 60))!
    expect(await verifyAuthToken(app, renewed)).toMatchObject({ id: "u1", email: "ada@example.com", role: "member", tv: 3 })
    expect(Date.now() / 1000 - app.jwt.verify<{ iat: number }>(renewed).iat).toBeLessThan(5)
  })
})
