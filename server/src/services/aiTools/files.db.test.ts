import type { Readable } from "node:stream"
import { eq } from "drizzle-orm"
import type { FastifyInstance } from "fastify"
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import { aiRequests, db, fileAttachments, fileFolders } from "../../db"
import { testApp } from "../../test/app"
import { makeFile, makeProject, makeUser, makeWorkspace } from "../../test/factories"
import { callTool, type ToolOutcome } from "../aiGate"
import type { ToolContext } from "./shared"

vi.mock("../storage", async (original) => ({
  ...(await original<typeof import("../storage")>()),
  putObjectStream: async (_key: string, body: Readable) => void (await body.toArray()),
  copyObject: async () => {},
}))

let app: FastifyInstance
beforeAll(async () => {
  app = await testApp()
})
afterAll(() => app.close())

async function contextOf(organizationId: string, askerId: string): Promise<ToolContext> {
  const [row] = await db
    .insert(aiRequests)
    .values({ organizationId, userId: askerId, source: "ai", place: { kind: "dm" } })
    .returning({ id: aiRequests.id })
  return {
    askerId,
    organizationId,
    isAdmin: false,
    via: { kind: "ai" },
    requestId: row.id,
    place: { kind: "dm" },
    audience: null,
    scopes: null,
    signal: new AbortController().signal,
  }
}

const dataOf = <T>(outcome: ToolOutcome) => {
  if (!("ok" in outcome) || !outcome.ok) throw new Error(`Expected a result, got ${JSON.stringify(outcome)}`)
  return outcome as { data: T; items?: { id: string; kind: string }[] }
}

describe("the AI's file tools", () => {
  it("make, fill, list, find, rename and move in the user's own files", async () => {
    const { orgId } = await makeWorkspace()
    const asker = await makeUser(orgId)
    const ctx = await contextOf(orgId, asker)

    const folder = dataOf<{ id: string }>(await callTool(ctx, "create_folder", { name: "Notes" })).data
    const inner = dataOf<{ id: string }>(await callTool(ctx, "create_folder", { name: "Old", folderId: folder.id })).data
    const text = dataOf<{ id: string; mime_type: string; size: number }>(
      await callTool(ctx, "add_file", { name: "plan.md", text: "# Plan", mimeType: "text/markdown", folderId: folder.id }),
    ).data
    expect(text).toMatchObject({ mime_type: "text/markdown", size: 6 })
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...Array(24).fill(0)])
    const image = dataOf<{ id: string; mime_type: string }>(
      await callTool(ctx, "add_file", { name: "dot.png", base64: png.toString("base64"), mimeType: "image/png" }),
    ).data
    expect(image.mime_type).toBe("image/png")

    const listed = dataOf(await callTool(ctx, "list_folder", { folderId: folder.id })).items!
    expect(listed.map((item) => item.id)).toEqual([inner.id, text.id])
    expect(dataOf(await callTool(ctx, "search_files", { query: "Notes" })).items!.map((item) => item.id)).toContain(folder.id)

    dataOf(await callTool(ctx, "rename_item", { kind: "folder", id: inner.id, name: "Archive" }))
    dataOf(await callTool(ctx, "move_item", { kind: "file", id: text.id, folderId: inner.id }))
    dataOf(await callTool(ctx, "move_item", { kind: "file", id: image.id, folderId: folder.id }))
    const [renamed] = await db.select().from(fileFolders).where(eq(fileFolders.id, inner.id))
    expect(renamed.name).toBe("Archive")
    const [moved] = await db.select().from(fileAttachments).where(eq(fileAttachments.id, text.id))
    expect(moved.folderId).toBe(inner.id)

    expect(await callTool(ctx, "add_file", { name: "x.txt" })).toEqual({ ok: false, error: "Give either text or base64" })
    expect(await callTool(ctx, "add_file", { name: "x.txt", text: "a", base64: "YQ==" })).toEqual({
      ok: false,
      error: "Give either text or base64",
    })
  })

  it("hold a folder delete, naming what goes with it, and refuse a member's project folder", async () => {
    const { orgId, adminId } = await makeWorkspace()
    const asker = await makeUser(orgId)
    const ctx = await contextOf(orgId, asker)
    const folder = dataOf<{ id: string }>(await callTool(ctx, "create_folder", { name: "Drafts" })).data
    await callTool(ctx, "create_folder", { name: "Inside", folderId: folder.id })
    await callTool(ctx, "add_file", { name: "a.txt", text: "a", folderId: folder.id })
    await callTool(ctx, "add_file", { name: "b.txt", text: "b", folderId: folder.id })

    const held = await callTool(ctx, "delete_folder", { folderId: folder.id })
    expect(held).toMatchObject({
      held: { items: [{ tool: "delete_folder", summary: "Move the folder Drafts to the trash, with the 2 files and 1 folder in it" }] },
    })

    // A project folder may hold other users' files, so a member who isn't a project admin is refused before any card
    const projectId = await makeProject(orgId, adminId)
    const [projectFolder] = await db
      .insert(fileFolders)
      .values({ name: "Shared", projectId, organizationId: orgId, createdBy: adminId })
      .returning({ id: fileFolders.id })
    expect(await callTool(ctx, "delete_folder", { folderId: projectFolder.id })).toEqual({
      ok: false,
      error: "The user can't move this folder to the trash. Its owner can, or in a project a project admin",
    })
  })

  it("copy another user's file to the user's own files", async () => {
    const { orgId, adminId } = await makeWorkspace()
    const member = await makeUser(orgId)
    const projectId = await makeProject(orgId, adminId)
    const fileId = await makeFile(orgId, adminId, { projectId, fileName: "brief.txt" })
    const copy = dataOf<{ id: string; name: string }>(await callTool(await contextOf(orgId, member), "copy_file", { fileId })).data
    expect(copy.name).toBe("brief.txt")
    const [row] = await db.select().from(fileAttachments).where(eq(fileAttachments.id, copy.id))
    expect(row).toMatchObject({ uploadedBy: member, projectId: null })
  })
})
