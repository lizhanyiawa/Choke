import type { FastifyInstance } from "fastify"
import { z } from "zod"

import { TELEMETRY_RETENTION_DAYS } from "@choke/shared/telemetry"

import { requireAdmin } from "../auth/admin"
import { purgeExpiredTelemetry } from "../telemetry"
import { buildOverview, OVERVIEW_RANGES } from "../telemetry-overview"

const overviewQuery = z.object({ range: z.enum(OVERVIEW_RANGES).default("7d") })

/** 数据监控后台：聚合在线、抽卡爆率、经济流水和匿名 UI 遥测。每个接口都先过 requireAdmin */
export async function adminTelemetryRoutes(app: FastifyInstance) {
  app.get("/admin/telemetry/overview", async (request, reply) => {
    if (!(await requireAdmin(request, reply))) return
    const { range } = overviewQuery.parse(request.query)
    return { ok: true, data: await buildOverview(range) }
  })

  app.post("/admin/telemetry/cleanup", async (request, reply) => {
    if (!(await requireAdmin(request, reply))) return
    const removed = await purgeExpiredTelemetry()
    return { ok: true, data: { removed, retentionDays: TELEMETRY_RETENTION_DAYS } }
  })
}
