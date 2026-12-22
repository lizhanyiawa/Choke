import type { FastifyInstance } from "fastify"
import { z } from "zod"

import { telemetryRetentionSchema } from "@choke/shared/telemetry"

import { requireAdmin } from "../auth/admin"
import { getRetentionDays, purgeExpiredTelemetry, setRetentionDays } from "../telemetry"
import { buildOverview, OVERVIEW_RANGES } from "../telemetry-overview"

const overviewQuery = z.object({ range: z.enum(OVERVIEW_RANGES).default("7d") })
const settingsBody = z.object({ retentionDays: telemetryRetentionSchema })

/** 数据监控后台：聚合在线、抽卡爆率、经济流水和匿名 UI 遥测。每个接口都先过 requireAdmin */
export async function adminTelemetryRoutes(app: FastifyInstance) {
  app.get("/admin/telemetry/overview", async (request, reply) => {
    if (!(await requireAdmin(request, reply))) return
    const { range } = overviewQuery.parse(request.query)
    return { ok: true, data: await buildOverview(range) }
  })

  app.post("/admin/telemetry/cleanup", async (request, reply) => {
    if (!(await requireAdmin(request, reply))) return
    const retentionDays = await getRetentionDays()
    const removed = await purgeExpiredTelemetry(retentionDays)
    return { ok: true, data: { removed, retentionDays } }
  })

  app.get("/admin/telemetry/settings", async (request, reply) => {
    if (!(await requireAdmin(request, reply))) return
    return { ok: true, data: { retentionDays: await getRetentionDays() } }
  })

  // 改完立刻按新天数清一次，后台看到的就是实际保留的数据
  app.post("/admin/telemetry/settings", async (request, reply) => {
    if (!(await requireAdmin(request, reply))) return
    const { retentionDays } = settingsBody.parse(request.body)
    await setRetentionDays(retentionDays)
    const removed = await purgeExpiredTelemetry(retentionDays)
    return { ok: true, data: { removed, retentionDays } }
  })
}
