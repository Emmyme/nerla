import { randomUUID } from "node:crypto"
import { and, eq, inArray } from "drizzle-orm"
import { z } from "zod"
import { db, fileAttachments, fileFolders } from "../../db"
import { can } from "../../utils/fileAccess"
import { AppError } from "../acting"
import type { FileDto, FolderDto } from "../fileQueries"
import { folderContents, folderFacts } from "../files"
import { folderName, folderShared } from "./docs"
import { call, clip, LIST_LIMIT, nameOf, projectName, projectShared, query, tool, uuid, type ToolContext } from "./shared"

/** A project file can be renamed by any member of its project, and a copy keeps its original's name, so who named those is unknown */
const fileAuthors = (file: { ownerId: string | null; projectId: string | null; nameCopied: boolean }): (string | null)[] => [
  file.ownerId,
  ...(file.projectId || file.nameCopied ? [null] : []),
]

async function copiedNames(ctx: ToolContext, ids: string[]): Promise<Set<string>> {
  if (ids.length === 0) return new Set()
  const rows = await db
    .select({ id: fileAttachments.id })
    .from(fileAttachments)
    .where(
      and(inArray(fileAttachments.id, ids), eq(fileAttachments.organizationId, ctx.organizationId), eq(fileAttachments.nameCopied, true)),
    )
  return new Set(rows.map((row) => row.id))
}

async function listedFileAuthors(ctx: ToolContext, files: FileDto[]): Promise<(string | null)[]> {
  const copied = await copiedNames(
    ctx,
    files.map((file) => file.id),
  )
  return files.flatMap((file) => fileAuthors({ ownerId: file.owner.id, projectId: file.projectId, nameCopied: copied.has(file.id) }))
}

/** A project folder can be renamed by any member of its project, so who named it is unknown */
async function folderAuthors(ctx: ToolContext, ids: string[]): Promise<(string | null)[]> {
  if (ids.length === 0) return []
  const rows = await db
    .select({ by: fileFolders.createdBy, projectId: fileFolders.projectId })
    .from(fileFolders)
    .where(and(inArray(fileFolders.id, ids), eq(fileFolders.organizationId, ctx.organizationId)))
  return rows.flatMap((row) => [row.by, ...(row.projectId ? [null] : [])])
}

const fileItem = (file: FileDto) => ({
  ref: { kind: file.docType ? ("doc" as const) : ("file" as const), id: file.id },
  id: file.id,
  name: file.name,
  kind: file.docType ?? file.kind,
  size: file.size,
  owner: file.owner.name,
  project_id: file.projectId,
  folder_id: file.folderId,
  updated_at: file.updatedAt,
})

const folderItem = (folder: FolderDto) => ({
  ref: { kind: "folder" as const, id: folder.id },
  id: folder.id,
  name: folder.name,
  kind: "folder",
  project_id: folder.projectId,
  parent_id: folder.parentId,
  updated_at: folder.updatedAt,
})

type FileList = { folders: FolderDto[]; files: FileDto[]; nextCursor: string | null }

const TYPES = ["image", "document", "pdf", "video", "audio", "paper", "board", "other"] as const

const searchFiles = tool({
  name: "search_files",
  area: "files",
  write: false,
  description: "Find folders, files, papers and boards the user can open, by name. A type finds only files of that type.",
  input: z.object({
    query: z.string().trim().min(1).max(100),
    type: z.enum(TYPES).optional(),
  }),
  async run(ctx, args) {
    const found = await call<FileList>(ctx, {
      method: "GET",
      url: `/api/files/search?${query({ q: args.query, type: args.type })}`,
    })
    const folders = found.folders.slice(0, LIST_LIMIT)
    const files = found.files.slice(0, LIST_LIMIT - folders.length)
    return {
      ok: true,
      data: null,
      items: [...folders.map(folderItem), ...files.map(fileItem)],
      authors: [
        ...(await folderAuthors(
          ctx,
          folders.map((folder) => folder.id),
        )),
        ...(await listedFileAuthors(ctx, files)),
      ],
    }
  },
})

type FileInfo = {
  id: string
  fileName: string
  fileSize: number
  mimeType: string | null
  createdAt: string
  uploader: { id: string; first_name: string | null; last_name: string | null } | null
}

const readFileInfo = tool({
  name: "read_file_info",
  area: "files",
  write: false,
  description: "Read a file's name, size, type, uploader and date. Never its contents.",
  input: z.object({ fileId: uuid }),
  async run(ctx, args) {
    const file = await call<FileInfo>(ctx, { method: "GET", url: `/api/files/${args.fileId}` })
    const [where] = await db
      .select({ projectId: fileAttachments.projectId, nameCopied: fileAttachments.nameCopied })
      .from(fileAttachments)
      .where(and(eq(fileAttachments.id, file.id), eq(fileAttachments.organizationId, ctx.organizationId)))
    const ref = { kind: "file" as const, id: file.id }
    const item = {
      ref,
      id: file.id,
      name: file.fileName,
      size: file.fileSize,
      mime_type: file.mimeType,
      created_at: file.createdAt,
      uploader: nameOf(file.uploader),
    }
    return {
      ok: true,
      data: null,
      items: [item],
      authors: fileAuthors({
        ownerId: file.uploader?.id ?? null,
        projectId: where?.projectId ?? null,
        nameCopied: where?.nameCopied ?? true,
      }),
      target: ref,
    }
  },
})

const place = {
  projectId: uuid.optional().describe("A project, for its files. Leave both out for the user's own files"),
  folderId: uuid.optional().describe("A folder, from list_folder or search_files"),
}
type Place = { projectId?: string; folderId?: string }

/** The project a folder is in, so a folder given alone lists from the right place */
async function projectOf(ctx: ToolContext, folderId: string): Promise<string | undefined> {
  const [folder] = await db
    .select({ projectId: fileFolders.projectId })
    .from(fileFolders)
    .where(and(eq(fileFolders.id, folderId), eq(fileFolders.organizationId, ctx.organizationId)))
    .limit(1)
  return folder?.projectId ?? undefined
}

const listFolder = tool({
  name: "list_folder",
  area: "files",
  write: false,
  description:
    "List the folders and files in one place: a folder, a project's files, or with neither the top of the user's own files. Folders come first.",
  input: z.object(place),
  async run(ctx, args) {
    const projectId = args.projectId ?? (args.folderId ? await projectOf(ctx, args.folderId) : undefined)
    const browse = (section: string) =>
      call<FileList>(ctx, { method: "GET", url: `/api/files/browse?${query({ section, projectId, folderId: args.folderId })}` })
    // A personal folder someone shared with the user lists from Shared, not from their own files
    const list = projectId
      ? await browse("project")
      : await browse("mine").catch((error) => {
          if (args.folderId && error instanceof AppError && error.status === 404) return browse("shared")
          throw error
        })
    const folders = list.folders.slice(0, LIST_LIMIT)
    const files = list.files.slice(0, LIST_LIMIT - folders.length)
    const cut = list.nextCursor || folders.length + files.length < list.folders.length + list.files.length
    const note = folders.length + files.length === 0 ? "This place is empty" : cut ? "Only the first items are shown" : null
    return {
      ok: true,
      data: note ? { note } : null,
      items: [...folders.map(folderItem), ...files.map(fileItem)],
      authors: [
        ...(await folderAuthors(
          ctx,
          folders.map((folder) => folder.id),
        )),
        ...(await listedFileAuthors(ctx, files)),
      ],
    }
  },
})

/** Whether a user besides the asker can open what goes in this place */
const placeShared = (ctx: ToolContext, args: Place) =>
  args.folderId ? folderShared(ctx, args.folderId) : args.projectId ? projectShared(ctx, args.projectId) : Promise.resolve(false)

async function placeText(ctx: ToolContext, args: Place): Promise<string> {
  if (args.folderId) return `in ${await folderName(ctx, args.folderId)}`
  return args.projectId ? `in the project ${clip(await projectName(ctx, args.projectId), 60)}` : "in your files"
}

const name = z.string().trim().min(1).max(255)

const createFolder = tool({
  name: "create_folder",
  area: "files",
  write: true,
  description: "Create a folder in a project, inside another folder, or in the user's own files.",
  input: z.object({ name, ...place }),
  alwaysGated: (args, ctx) => placeShared(ctx, args),
  othersCanSee: placeShared,
  async run(ctx, args) {
    const folder = await call<FolderDto>(ctx, {
      method: "POST",
      url: "/api/files/folders",
      body: { name: args.name, projectId: args.projectId, parentId: args.folderId },
    })
    return { ok: true, data: { id: folder.id, name: folder.name }, authors: [], target: { kind: "folder", id: folder.id } }
  },
  async summary(args, ctx) {
    return `Create folder ${clip(args.name)} ${await placeText(ctx, args)}`
  },
})

const TEXT_MAX = 1_000_000
const BASE64_MAX = 7_000_000
const MIME = /^[a-z0-9.+-]+\/[a-z0-9.+-]+$/i

const bytesOf = (args: { text?: string; base64?: string }) =>
  args.text !== undefined ? Buffer.from(args.text, "utf8") : Buffer.from(args.base64 ?? "", "base64")

const sizeText = (bytes: number) =>
  bytes < 1024 ? `${bytes} B` : bytes < 1024 * 1024 ? `${(bytes / 1024).toFixed(1)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`

/** One file as the multipart body the upload route reads */
function multipart(fileName: string, mimeType: string, bytes: Buffer) {
  const boundary = `nerla-${randomUUID()}`
  const head = `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${fileName.replace(/["\\\r\n]/g, "_")}"\r\nContent-Type: ${mimeType}\r\n\r\n`
  return {
    body: Buffer.concat([Buffer.from(head), bytes, Buffer.from(`\r\n--${boundary}--\r\n`)]),
    headers: { "content-type": `multipart/form-data; boundary=${boundary}` },
  }
}

const addFile = tool({
  name: "add_file",
  area: "files",
  write: true,
  description:
    "Add a file to a project, a folder or the user's own files. Give text for a text file, or base64 for any other file, never both. The server checks the type against the bytes.",
  input: z.object({
    name: name.describe("The file name with its extension, such as notes.md"),
    text: z.string().max(TEXT_MAX).optional().describe("The whole contents of a text file"),
    base64: z.base64().max(BASE64_MAX).optional().describe("The bytes of any other file, in base64"),
    mimeType: z.string().max(100).regex(MIME).optional().describe("Such as text/markdown or image/png"),
    ...place,
  }),
  alwaysGated: (args, ctx) => placeShared(ctx, args),
  othersCanSee: placeShared,
  async precheck(_ctx, args) {
    return (args.text === undefined) === (args.base64 === undefined) ? "Give either text or base64" : null
  },
  async run(ctx, args) {
    const mimeType = args.mimeType ?? (args.text !== undefined ? "text/plain" : "application/octet-stream")
    const file = await call<{ id: string; fileName: string; fileSize: number; mimeType: string }>(ctx, {
      method: "POST",
      url: `/api/files/upload?${query({ purpose: "file", projectId: args.projectId, folderId: args.folderId })}`,
      ...multipart(args.name, mimeType, bytesOf(args)),
    })
    return {
      ok: true,
      data: { id: file.id, name: file.fileName, size: file.fileSize, mime_type: file.mimeType },
      authors: [],
      target: { kind: "file", id: file.id },
    }
  },
  async summary(args, ctx) {
    return `Add file ${clip(args.name)} (${sizeText(bytesOf(args).length)}) ${await placeText(ctx, args)}`
  },
})

const KIND = z.enum(["file", "folder"]).describe("file for any file, paper or board")
type Item = { kind: "file" | "folder"; id: string }

const itemUrl = (item: Item) => (item.kind === "file" ? `/api/files/${item.id}` : `/api/files/folders/${item.id}`)

/** The item's name as the user can see it, for a card */
async function itemName(ctx: ToolContext, item: Item): Promise<string> {
  if (item.kind === "folder") return folderName(ctx, item.id)
  const file = await call<{ fileName: string }>(ctx, { method: "GET", url: `/api/files/${item.id}` })
  return clip(file.fileName)
}

const moveItem = tool({
  name: "move_item",
  area: "files",
  write: true,
  description:
    "Move a file or folder into another folder, or with folderId null out to the top of its place. It stays in its own project or the user's own files.",
  input: z.object({ kind: KIND, id: uuid, folderId: uuid.nullable().describe("The folder to move it into") }),
  async run(ctx, args) {
    await call(ctx, {
      method: "PATCH",
      url: itemUrl(args),
      body: args.kind === "file" ? { folderId: args.folderId } : { parentId: args.folderId },
    })
    return { ok: true, data: { id: args.id, moved: true }, authors: [], target: { kind: args.kind, id: args.id } }
  },
  async summary(args, ctx) {
    const to = args.folderId ? `into ${await folderName(ctx, args.folderId)}` : "out to the top of its place"
    return `Move ${await itemName(ctx, args)} ${to}`
  },
})

const renameItem = tool({
  name: "rename_item",
  area: "files",
  write: true,
  description: "Rename a file, paper, board or folder.",
  input: z.object({ kind: KIND, id: uuid, name }),
  async run(ctx, args) {
    await call(ctx, { method: "PATCH", url: itemUrl(args), body: { name: args.name } })
    return { ok: true, data: { id: args.id, name: args.name }, authors: [], target: { kind: args.kind, id: args.id } }
  },
  async summary(args, ctx) {
    return `Rename ${await itemName(ctx, args)} to ${clip(args.name)}`
  },
})

const copyFile = tool({
  name: "copy_file",
  area: "files",
  write: true,
  description: "Save a copy of a file, paper or board someone else owns to the top of the user's own files. Move it after with move_item.",
  input: z.object({ fileId: uuid }),
  // The copy is the user's own until they share it
  othersCanSee: async () => false,
  async run(ctx, args) {
    const copy = await call<FileDto>(ctx, { method: "POST", url: `/api/files/${args.fileId}/copy` })
    return {
      ok: true,
      data: { id: copy.id, name: copy.name, kind: copy.docType ?? copy.kind },
      authors: fileAuthors({ ownerId: copy.owner.id, projectId: null, nameCopied: true }),
      target: { kind: copy.docType ? "doc" : "file", id: copy.id },
    }
  },
  async summary(args, ctx) {
    return `Save a copy of ${await itemName(ctx, { kind: "file", id: args.fileId })} to your files`
  },
})

const count = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`

const deleteFolder = tool({
  name: "delete_folder",
  area: "files",
  write: true,
  alwaysGated: () => true,
  description:
    "Move a folder to the trash with every folder and file in it, where they can be restored together for 30 days. It always waits for the user's Allow.",
  input: z.object({ folderId: uuid }),
  async precheck(ctx, args) {
    const loaded = await folderFacts(
      args.folderId,
      { userId: ctx.askerId, organizationId: ctx.organizationId, isOrgAdmin: ctx.isAdmin },
      db,
    )
    if (!loaded || !can("view", loaded.facts, loaded.viewer) || loaded.folder.deletedAt) return "not found"
    // As trashFolder decides: a project folder may hold other users' files, so only a project admin may trash one
    const may = can("trash", loaded.facts, loaded.viewer) && (!loaded.folder.projectId || loaded.viewer.projectRole === "admin")
    return may ? null : "The user can't move this folder to the trash. Its owner can, or in a project a project admin"
  },
  async run(ctx, args) {
    const authors = await folderAuthors(ctx, [args.folderId])
    await call(ctx, { method: "DELETE", url: `/api/files/folders/${args.folderId}` })
    return { ok: true, data: { id: args.folderId, in_trash: true }, authors, target: { kind: "folder", id: args.folderId } }
  },
  async summary(args, ctx) {
    const [folder, inside] = await Promise.all([folderName(ctx, args.folderId), folderContents(args.folderId, ctx.organizationId)])
    const what = [inside.files ? count(inside.files, "file") : "", inside.folders ? count(inside.folders, "folder") : ""].filter(Boolean)
    return `Move ${folder} to the trash${what.length ? `, with the ${what.join(" and ")} in it` : ""}`
  },
})

export const FILE_TOOLS = [searchFiles, readFileInfo, listFolder, createFolder, addFile, moveItem, renameItem, copyFile, deleteFolder]
