import { eq } from "drizzle-orm"
import type { FastifyBaseLogger } from "fastify"

import { LOG_SETTINGS_DEFAULT, logSettingsSchema, type LogSettings } from "@choke/shared/log-settings"

import { db } from "./db/client"
import { appSettings } from "./db/schema"
import { cleanupDue, purgeLogFiles } from "./log-files"
import { onlineSamplerDisabled } from "./online-sampler"

const SETTINGS_KEY = "logs.cleanup"
const CHECK_MS = 10 * 60_000

export async function getLogSettings(): Promise<LogSettings> {
  const [row] = await db.select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, SETTINGS_KEY)).limit(1)
  const parsed = logSettingsSchema.safeParse(row?.value)
  return parsed.success ? parsed.data : LOG_SETTINGS_DEFAULT
}

export async function setLogSettings(value: LogSettings): Promise<void> {
  await db
    .insert(appSettings)
    .values({ key: SETTINGS_KEY, value })
    .onConflictDoUpdate({ target: appSettings.key, set: { value, updatedAt: new Date() } })
}

/** 启动时清一次，之后按后台设置的频次和钟点清；返回停止函数 */
export function startLogCleanup(log?: FastifyBaseLogger): () => void {
  if (onlineSamplerDisabled()) return () => {}
  let lastRun = 0
  const run = async () => {
    const settings = await getLogSettings()
    if (lastRun && !cleanupDue(settings, lastRun)) return
    await purgeLogFiles(settings)
    lastRun = Date.now()
  }
  const tick = () => void run().catch((error) => log?.warn({ err: error }, "log cleanup failed"))
  tick()
  const timer = setInterval(tick, CHECK_MS)
  timer.unref()
  return () => clearInterval(timer)
}
