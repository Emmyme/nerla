import { createHmac, hkdfSync, timingSafeEqual } from "node:crypto"
import type { FastifyReply } from "fastify"
import { serverInstant } from "./chatAccess"

export const LINK_UNLOCK_COOKIE = "nerla_link_unlock"
const LIFETIME_MS = 12 * 60 * 60 * 1000

// The key is derived on each use, since JWT_SECRET may come from its file after this module loads
const sign = (payload: string) =>
  createHmac("sha256", Buffer.from(hkdfSync("sha256", process.env.JWT_SECRET!, "", "nerla link unlock", 32)))
    .update(payload)
    .digest("base64url")

/** The proof that a visitor typed a link's password: good for 12 hours, or until the link expires if that is sooner */
export function signLinkUnlock(linkId: string, linkExpiresAt: string | null, now: Date): string {
  const expires = Math.min(now.getTime() + LIFETIME_MS, linkExpiresAt ? serverInstant(linkExpiresAt) : Infinity)
  const payload = `${linkId}.${expires}`
  return `${payload}.${sign(payload)}`
}

export function isLinkUnlocked(value: string | undefined, linkId: string, now: Date): boolean {
  const [id, expires, mac, ...rest] = value?.split(".") ?? []
  if (!id || !/^\d+$/.test(expires ?? "") || !mac || rest.length || id !== linkId || Number(expires) <= now.getTime()) return false
  const want = Buffer.from(sign(`${id}.${expires}`))
  const got = Buffer.from(mac)
  return got.length === want.length && timingSafeEqual(got, want)
}

export function setLinkUnlockCookie(reply: FastifyReply, token: string, value: string): void {
  reply.setCookie(LINK_UNLOCK_COOKIE, value, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: `/api/public/links/${token}`,
  })
}
