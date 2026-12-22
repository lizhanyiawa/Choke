import type { FastifyInstance } from "fastify"

import { logSettingsSchema } from "@choke/shared/log-settings"

import { requireAdmin } from "../auth/admin"
import { getLogSettings, setLogSettings } from "../log-cleanup"
import { logUsage, purgeLogFiles, recentIssues } from "../log-files"

/** 服务器日志的保留与清理设置 */
export async function adminLogRoutes(app: FastifyInstance) {
  app.get("/admin/logs/settings", async (request, reply) => {
    if (!(await requireAdmin(request, reply))) return
    return { ok: true, data: { settings: await getLogSettings(), usage: await logUsage() } }
  })

  app.get("/admin/logs/issues", async (request, reply) => {
    if (!(await requireAdmin(request, reply))) return
    return { ok: true, data: { issues: await recentIssues(100) } }
  })

  // 改完立刻按新设置清一次
  app.post("/admin/logs/settings", async (request, reply) => {
    if (!(await requireAdmin(request, reply))) return
    const settings = logSettingsSchema.parse(request.body)
    await setLogSettings(settings)
    const removed = await purgeLogFiles(settings)
    return { ok: true, data: { settings, usage: await logUsage(), removed } }
  })
}
