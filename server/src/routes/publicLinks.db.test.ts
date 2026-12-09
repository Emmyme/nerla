import bcrypt from "bcryptjs"
import { sql } from "drizzle-orm"
import type { FastifyInstance } from "fastify"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { db, fileAttachments, fileFolders } from "../db"
import { caller, testApp } from "../test/app"
import { makeWorkspace } from "../test/factories"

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
    const { res } = await linkedFolder({ password: "kitten pass" })
    expect(res.statusCode).toBe(201)
    const { id, hasPassword } = res.json<{ id: string; hasPassword: boolean }>()
    expect(hasPassword).toBe(true)
    const [{ hash }] = await db.execute<{ hash: string }>(sql`select password_hash as hash from file_share_links where id = ${id}::uuid`)
    expect(hash).not.toBe("kitten pass")
    expect(await bcrypt.compare("kitten pass", hash)).toBe(true)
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
})
