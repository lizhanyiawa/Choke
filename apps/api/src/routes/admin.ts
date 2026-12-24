import { asc, eq, or, sql } from "drizzle-orm"
import type { FastifyInstance } from "fastify"
import { z } from "zod"

import { mailAudienceSchema } from "@choke/shared/mail"

import { broadcastMail, listBatches, previewAudience } from "../admin-mail"
import { isEffectiveAdmin, isSuperAdmin, requireAdmin, requireSuperAdmin, superAdminOsuIds } from "../auth/admin"
import { db } from "../db/client"
import { invalidateCardCache } from "../gacha/open"
import { hidePlayer, listHiddenPlayers, unhidePlayer } from "../hidden-players"
import { invalidatePublicCardsCache } from "./cards"
import { users } from "../db/schema"
import { guardAbort } from "../tx"

const searchSchema = z.object({ q: z.string().trim().min(1).max(60) })
const previewSchema = z.object({ audience: mailAudienceSchema })
const setAdminSchema = z.object({ userId: z.string().min(1).max(64), isAdmin: z.boolean() })
const osuIdSchema = z.coerce.number().int().positive().max(Number.MAX_SAFE_INTEGER)
const hideSchema = z.object({ osuId: osuIdSchema, reason: z.string().trim().max(200).default("") })

const dropCardCaches = () => {
  invalidateCardCache()
  invalidatePublicCardsCache()
}

/** LIKE 里的 % _ \ 要转义，否则搜 "_" 会命中所有人 */
const likePattern = (q: string) => `%${q.replace(/[\\%_]/g, (ch) => `\\${ch}`)}%`

/**
 * 管理员后台接口：每个接口都先过 requireAdmin（每次查库，撤销管理员立刻生效）。
 * 现在只有发邮件；以后加别的后台功能也挂在 /admin 下面。
 */
export async function adminRoutes(app: FastifyInstance) {
  app.get("/admin/users", async (request, reply) => {
    if (!(await requireAdmin(request, reply))) return
    const { q } = searchSchema.parse(request.query)
    const asNumber = /^\d+$/.test(q) ? Number(q) : null
    const rows = await db
      .select({
        id: users.id,
        username: users.username,
        publicId: users.publicId,
        level: users.playerLevel,
        osuId: users.osuId,
        isAdmin: users.isAdmin,
      })
      .from(users)
      .where(
        or(
          eq(users.id, q),
          sql`${users.username} ILIKE ${likePattern(q)}`,
          asNumber !== null && asNumber < 2_000_000_000 ? eq(users.publicId, asNumber) : undefined,
        ),
      )
      .orderBy(asc(users.username))
      .limit(20)
    return {
      ok: true,
      data: {
        users: rows.map((r) => ({
          id: r.id,
          username: r.username,
          publicId: r.publicId,
          level: r.level,
          isAdmin: isEffectiveAdmin(r),
          isSuperAdmin: isSuperAdmin(r.id, r.osuId),
        })),
      },
    }
  })

  app.post("/admin/mails/preview", async (request, reply) => {
    if (!(await requireAdmin(request, reply))) return
    const { audience } = previewSchema.parse(request.body)
    const result = await guardAbort(reply, () => previewAudience(audience))
    if (!result) return
    return { ok: true, data: result }
  })

  app.post("/admin/mails", async (request, reply) => {
    const adminId = await requireAdmin(request, reply)
    if (!adminId) return
    const result = await guardAbort(reply, () => broadcastMail(adminId, request.body))
    if (!result) return
    request.log.info({ adminId, ...result }, "admin mail sent")
    return { ok: true, data: result }
  })

  app.get("/admin/mail-batches", async (request, reply) => {
    if (!(await requireAdmin(request, reply))) return
    const batches = await listBatches()
    return {
      ok: true,
      data: {
        batches: batches.map((batch) => ({ ...batch, createdAt: batch.createdAt.toISOString() })),
      },
    }
  })

  app.get("/admin/hidden-players", async (request, reply) => {
    if (!(await requireAdmin(request, reply))) return
    return { ok: true, data: { players: await listHiddenPlayers() } }
  })

  app.post("/admin/hidden-players", async (request, reply) => {
    const adminId = await requireAdmin(request, reply)
    if (!adminId) return
    const { osuId, reason } = hideSchema.parse(request.body)
    const result = await hidePlayer(osuId, reason, adminId)
    dropCardCaches()
    request.log.info({ adminId, osuId, ...result }, "player hidden")
    return { ok: true, data: result }
  })

  app.delete("/admin/hidden-players/:osuId", async (request, reply) => {
    const adminId = await requireAdmin(request, reply)
    if (!adminId) return
    const osuId = osuIdSchema.parse((request.params as { osuId: string }).osuId)
    const result = await unhidePlayer(osuId)
    if (!result) {
      return reply.code(404).send({ ok: false, error: { code: "not_hidden", message: "这个玩家不在隐藏名单里" } })
    }
    dropCardCaches()
    request.log.info({ adminId, osuId, ...result }, "player unhidden")
    return { ok: true, data: result }
  })

  app.get("/admin/admins", async (request, reply) => {
    if (!(await requireSuperAdmin(request, reply))) return
    const superIds = [...superAdminOsuIds()]
    const rows = await db
      .select({
        id: users.id,
        username: users.username,
        publicId: users.publicId,
        level: users.playerLevel,
        osuId: users.osuId,
        isAdmin: users.isAdmin,
      })
      .from(users)
      .where(
        or(
          eq(users.isAdmin, true),
          ...superIds.map((osuId) => eq(users.osuId, osuId)),
          ...superIds.map((osuId) => eq(users.id, `osu-${osuId}`)),
        ),
      )
      .orderBy(asc(users.username))
    return {
      ok: true,
      data: {
        superAdminOsuIds: superIds,
        admins: rows.map((r) => ({
          id: r.id,
          username: r.username,
          publicId: r.publicId,
          level: r.level,
          isAdmin: isEffectiveAdmin(r),
          isSuperAdmin: isSuperAdmin(r.id, r.osuId),
        })),
      },
    }
  })

  app.post("/admin/admins", async (request, reply) => {
    const actorId = await requireSuperAdmin(request, reply)
    if (!actorId) return
    const { userId, isAdmin: nextAdmin } = setAdminSchema.parse(request.body)
    const [target] = await db
      .select({ id: users.id, username: users.username, publicId: users.publicId, level: users.playerLevel, osuId: users.osuId, isAdmin: users.isAdmin })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1)
    if (!target) {
      return reply.code(404).send({ ok: false, error: { code: "user_not_found", message: `找不到用户：${userId}` } })
    }
    if (!nextAdmin && isSuperAdmin(target.id, target.osuId)) {
      return reply.code(400).send({ ok: false, error: { code: "cannot_revoke_super", message: "超级管理员由服务端配置指定，不能在后台撤销" } })
    }
    const [updated] = await db
      .update(users)
      .set({ isAdmin: nextAdmin })
      .where(eq(users.id, userId))
      .returning({
        id: users.id,
        username: users.username,
        publicId: users.publicId,
        level: users.playerLevel,
        osuId: users.osuId,
        isAdmin: users.isAdmin,
      })
    request.log.info({ actorId, targetId: userId, isAdmin: nextAdmin }, "admin role updated")
    return {
      ok: true,
      data: {
        user: {
          id: updated!.id,
          username: updated!.username,
          publicId: updated!.publicId,
          level: updated!.level,
          isAdmin: isEffectiveAdmin(updated!),
          isSuperAdmin: isSuperAdmin(updated!.id, updated!.osuId),
        },
      },
    }
  })
}
