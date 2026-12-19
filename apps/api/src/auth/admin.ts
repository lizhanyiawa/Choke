import { eq } from "drizzle-orm"
import type { FastifyReply, FastifyRequest } from "fastify"

import { isAdmin } from "../admin-mail"
import { db } from "../db/client"
import { users } from "../db/schema"
import { requireSession } from "./guard"

/** 从服务端环境变量读取超级管理员 osu! 数字 ID（不入库、不受清库影响） */
export function superAdminOsuIds(): Set<number> {
  const raw = process.env.SUPER_ADMIN_OSU_IDS ?? ""
  const ids = new Set<number>()
  for (const part of raw.split(/[\s,]+/)) {
    const n = Number(part.trim())
    if (Number.isInteger(n) && n > 0) ids.add(n)
  }
  return ids
}

export function isSuperAdmin(userId: string, osuId?: number | null): boolean {
  const ids = superAdminOsuIds()
  if (ids.size === 0) return false
  if (osuId != null && ids.has(osuId)) return true
  if (userId.startsWith("osu-")) {
    const parsed = Number(userId.slice(4))
    if (Number.isInteger(parsed) && ids.has(parsed)) return true
  }
  return false
}

export function isEffectiveAdmin(user: { id: string; osuId?: number | null; isAdmin: boolean }): boolean {
  return user.isAdmin || isSuperAdmin(user.id, user.osuId)
}

/** 要求已登录且是管理员（超级管理员或库内册封的管理员）：未登录 401，不是管理员 403；失败时返回 null */
export async function requireAdmin(request: FastifyRequest, reply: FastifyReply): Promise<string | null> {
  const userId = requireSession(request, reply)
  if (!userId) return null
  if (!(await isAdmin(userId))) {
    reply.code(403).send({ ok: false, error: { code: "forbidden", message: "需要管理员权限" } })
    return null
  }
  return userId
}

/** 要求已登录且是服务端配置指定的超级管理员（只有这一档能册封/撤销普通管理员） */
export async function requireSuperAdmin(request: FastifyRequest, reply: FastifyReply): Promise<string | null> {
  const userId = requireSession(request, reply)
  if (!userId) return null
  const [row] = await db.select({ id: users.id, osuId: users.osuId }).from(users).where(eq(users.id, userId)).limit(1)
  if (!row || !isSuperAdmin(row.id, row.osuId)) {
    reply.code(403).send({ ok: false, error: { code: "forbidden", message: "需要超级管理员权限" } })
    return null
  }
  return userId
}
