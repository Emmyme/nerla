import bcrypt from "bcryptjs"
import { eq, sql } from "drizzle-orm"
import type { FastifyInstance, FastifyReply } from "fastify"
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import { db, fileAttachments, fileFolders, fileShareLinks } from "../db"
import { caller, testApp } from "../test/app"
import { makeWorkspace } from "../test/factories"

vi.mock("../services/storage", async (original) => ({
  ...(await original<typeof import("../services/storage")>()),
  sendDownload: async (reply: FastifyReply, _file: unknown, _log: unknown, onStart?: () => Promise<unknown>) => {
    await onStart?.()
    return reply.send("meow")
  },
}))

let app: FastifyInstance

beforeAll(async () => {
  app = await testApp()
})

afterAll(() => app.close())

/** A folder holding one file, and a link to it made through the API */
async function linkedFolder(link: object = {}) {
  const { orgId, adminId } = await makeWorkspace()
  const [folder] = await db.insert(fileFolders).values({ name: "Shared", organizationId: orgId, createdBy: adminId }).returning()
  await db.insert(fileAttachments).values({
    fileName: "cat.png",
    filePath: `users/${adminId}/cat.png`,
    fileSize: 10,
    mimeType: "image/png",
    uploadedBy: adminId,
    organizationId: orgId,
    folderId: folder.id,
  })
  const as = caller(app, adminId)
  const res = await as("POST", `/api/files/folders/${folder.id}/links`, link)
  const token = res.statusCode === 201 ? res.json<{ url: string }>().url.split("/").pop()! : ""
  return { res, token, folder, as }
}

describe("link passwords", () => {
  it("a link made with a password says so and keeps only a hash", async () => {
    const { res } = await linkedFolder({ password: "test-password" })
    expect(res.statusCode).toBe(201)
    const { id, hasPassword } = res.json<{ id: string; hasPassword: boolean }>()
    expect(hasPassword).toBe(true)
    const [{ hash }] = await db.execute<{ hash: string }>(sql`select password_hash as hash from file_share_links where id = ${id}::uuid`)
    expect(hash).not.toBe("test-password")
    expect(await bcrypt.compare("test-password", hash)).toBe(true)
  })

  it("a password under 6 or over 128 characters is refused", async () => {
    for (const password of ["12345", "x".repeat(129)]) {
      const { res } = await linkedFolder({ password })
      expect(res.statusCode).toBe(400)
    }
  })

  it("a link without a password is unchanged", async () => {
    const { res, token } = await linkedFolder()
    expect(res.statusCode).toBe(201)
    expect(res.json<{ hasPassword: boolean }>().hasPassword).toBe(false)
    const listed = await app.inject({ method: "GET", url: `/api/public/links/${token}` })
    expect(listed.statusCode).toBe(200)
    expect(listed.json<{ name: string; files: { name: string }[] }>().name).toBe("Shared")
  })

  describe("a protected link", () => {
    const PASSWORD = { password: "test-password" }
    const unlock = (token: string, password: string, remoteAddress?: string) =>
      app.inject({ method: "POST", url: `/api/public/links/${token}/unlock`, payload: { password }, remoteAddress })
    const cookieOf = (res: Awaited<ReturnType<typeof unlock>>) => `${res.cookies[0].name}=${res.cookies[0].value}`
    const get = (token: string, cookie?: string, path = "") =>
      app.inject({ method: "GET", url: `/api/public/links/${token}${path}`, headers: cookie ? { cookie } : {} })
    const fileOf = async (folderId: string) => (await db.select().from(fileAttachments).where(eq(fileAttachments.folderId, folderId)))[0].id

    it("a locked listing shows nothing of the folder", async () => {
      const { token } = await linkedFolder(PASSWORD)
      const res = await get(token)
      expect(res.statusCode).toBe(401)
      expect(res.json()).toEqual({ error: "Password required", locked: true })
    })

    it("a locked download refuses", async () => {
      const { token, folder } = await linkedFolder(PASSWORD)
      expect((await get(token, undefined, `/files/${await fileOf(folder.id)}/download`)).statusCode).toBe(401)
    })

    it("a wrong password is refused, and the right one opens listing and downloads", async () => {
      const { token, folder } = await linkedFolder(PASSWORD)
      const wrong = await unlock(token, "wrong-password")
      expect(wrong.statusCode).toBe(401)
      expect(wrong.json()).toEqual({ error: "Wrong password" })
      const right = await unlock(token, "test-password")
      expect(right.statusCode).toBe(204)
      expect(right.headers["set-cookie"]).toContain(`Path=/api/public/links/${token}`)
      expect(right.headers["set-cookie"]).toContain("HttpOnly")
      const cookie = cookieOf(right)
      expect((await get(token, cookie)).statusCode).toBe(200)
      expect((await get(token, cookie, `/files/${await fileOf(folder.id)}/download`)).statusCode).toBe(200)
    })

    it("the password is taken exactly as typed", async () => {
      const { token } = await linkedFolder({ password: "  Pässword 7 " })
      expect((await unlock(token, "Pässword 7", "10.0.0.1")).statusCode).toBe(401)
      expect((await unlock(token, "  Pässword 7 ", "10.0.0.1")).statusCode).toBe(204)
    })

    it("one link's cookie doesn't open another", async () => {
      const a = await linkedFolder(PASSWORD)
      const b = await linkedFolder(PASSWORD)
      const cookie = cookieOf(await unlock(a.token, "test-password"))
      expect((await get(b.token, cookie)).statusCode).toBe(401)
    })

    it("a revoked or expired link refuses even with its cookie", async () => {
      for (const change of [{ revokedAt: sql`now()` }, { expiresAt: sql`now() - interval '1 minute'` }]) {
        const { res, token } = await linkedFolder(PASSWORD)
        const cookie = cookieOf(await unlock(token, "test-password"))
        await db.update(fileShareLinks).set(change).where(eq(fileShareLinks.id, res.json<{ id: string }>().id))
        expect((await get(token, cookie)).statusCode).toBe(404)
      }
    })

    it("unlocking a link without a password answers not found", async () => {
      const { token } = await linkedFolder()
      expect((await unlock(token, "anything")).statusCode).toBe(404)
    })

    it("one address gets 5 tries a minute", async () => {
      const { token } = await linkedFolder(PASSWORD)
      const codes = []
      for (let i = 0; i < 6; i++) codes.push((await unlock(token, "wrong-password", "10.0.1.1")).statusCode)
      expect(codes).toEqual([401, 401, 401, 401, 401, 429])
    })

    it("10 tries at one link from different addresses pause it", async () => {
      const { token } = await linkedFolder(PASSWORD)
      for (let i = 0; i < 10; i++) expect((await unlock(token, "wrong-password", `10.0.2.${i + 1}`)).statusCode).toBe(401)
      const res = await unlock(token, "test-password", "10.0.2.99")
      expect(res.statusCode).toBe(429)
      expect(Number(res.headers["retry-after"])).toBeGreaterThan(0)
    })

    it("a right password gives back only its own try", async () => {
      const { token } = await linkedFolder(PASSWORD)
      for (let i = 0; i < 9; i++) expect((await unlock(token, "wrong-password", `10.0.3.${i + 1}`)).statusCode).toBe(401)
      expect((await unlock(token, "test-password", "10.0.3.50")).statusCode).toBe(204)
      expect((await unlock(token, "wrong-password", "10.0.3.51")).statusCode).toBe(401)
      expect((await unlock(token, "test-password", "10.0.3.52")).statusCode).toBe(429)
    })
  })
})

describe("previews of a shared file", () => {
  const read = (token: string, fileId: string, query = "", remoteAddress?: string, cookie?: string) =>
    app.inject({
      method: "GET",
      url: `/api/public/links/${token}/files/${fileId}/download${query}`,
      remoteAddress,
      headers: cookie ? { cookie } : {},
    })
  const downloads = async (id: string) => (await db.select().from(fileShareLinks).where(eq(fileShareLinks.id, id)))[0].downloadCount
  const fileIn = async (folderId: string) => (await db.select().from(fileAttachments).where(eq(fileAttachments.folderId, folderId)))[0].id

  it("a preview leaves the download count alone and a plain download adds one", async () => {
    const { res, token, folder } = await linkedFolder()
    const linkId = res.json<{ id: string }>().id
    const fileId = await fileIn(folder.id)
    expect((await read(token, fileId, "?preview=1")).statusCode).toBe(200)
    expect(await downloads(linkId)).toBe(0)
    expect((await read(token, fileId)).statusCode).toBe(200)
    expect(await downloads(linkId)).toBe(1)
  })

  it("a preview of a locked link refuses", async () => {
    const { token, folder } = await linkedFolder({ password: "test-password" })
    expect((await read(token, await fileIn(folder.id), "?preview=1")).statusCode).toBe(401)
  })

  it("an unknown preview value is refused", async () => {
    const { token, folder } = await linkedFolder()
    expect((await read(token, await fileIn(folder.id), "?preview=0")).statusCode).toBe(404)
  })

  it("previews are limited apart from downloads, at 120 a minute", async () => {
    const { token, folder } = await linkedFolder()
    const fileId = await fileIn(folder.id)
    const codes = new Set<number>()
    for (let i = 0; i < 120; i++) codes.add((await read(token, fileId, "?preview=1", "10.0.4.1")).statusCode)
    expect([...codes]).toEqual([200])
    expect((await read(token, fileId, "?preview=1", "10.0.4.1")).statusCode).toBe(429)
    expect((await read(token, fileId, "", "10.0.4.1")).statusCode).toBe(200)
  })
})
