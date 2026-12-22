import { eq, inArray, lt } from "drizzle-orm"
import type { FastifyBaseLogger } from "fastify"

import {
  TELEMETRY_RETENTION_DAYS,
  telemetryRetentionSchema,
  type TelemetryEventInput,
} from "@choke/shared/telemetry"

import { db } from "./db/client"
import { appSettings, telemetryEvents } from "./db/schema"
import { onlineSamplerDisabled } from "./online-sampler"
import type { Tx } from "./tx"

/**
 * 匿名遥测的落库。这里（以及上面的路由）刻意不接触 userId、IP、cookie：
 * 表里只有浏览器自己生成的一次性会话 id，没法反查到任何账号。
 */
export async function recordTelemetry(
  sessionId: string,
  events: readonly TelemetryEventInput[],
  executor: Tx | typeof db = db,
): Promise<void> {
  if (events.length === 0) return
  await executor.insert(telemetryEvents).values(
    events.map((event) => ({
      anonSessionId: sessionId,
      eventType: event.type,
      page: event.page,
      target: event.target ?? null,
      durationMs: event.durationMs ?? null,
      uiMode: event.uiMode,
      meta: event.meta ?? null,
    })),
  )
}

const PURGE_BATCH = 5000
const RETENTION_KEY = "telemetry.retention_days"
const PURGE_INTERVAL_MS = 60 * 60_000

/** 后台设过就用设的值，否则用默认的 30 天 */
export async function getRetentionDays(executor: Tx | typeof db = db): Promise<number> {
  const [row] = await executor
    .select({ value: appSettings.value })
    .from(appSettings)
    .where(eq(appSettings.key, RETENTION_KEY))
    .limit(1)
  const parsed = telemetryRetentionSchema.safeParse(row?.value)
  return parsed.success ? parsed.data : TELEMETRY_RETENTION_DAYS
}

export async function setRetentionDays(days: number, executor: Tx | typeof db = db): Promise<void> {
  await executor
    .insert(appSettings)
    .values({ key: RETENTION_KEY, value: days })
    .onConflictDoUpdate({ target: appSettings.key, set: { value: days, updatedAt: new Date() } })
}

/**
 * 删掉超过保留天数的遥测事件（不传天数就用后台设置），返回删了多少行。
 * 分批删，每批一条短事务，数据多的时候也不会长时间锁表。
 */
export async function purgeExpiredTelemetry(
  retentionDays?: number,
  now: number = Date.now(),
  executor: Tx | typeof db = db,
): Promise<number> {
  const days = retentionDays ?? (await getRetentionDays(executor))
  const cutoff = new Date(now - days * 24 * 60 * 60 * 1000)
  let total = 0
  for (;;) {
    const expired = executor
      .select({ id: telemetryEvents.id })
      .from(telemetryEvents)
      .where(lt(telemetryEvents.createdAt, cutoff))
      .limit(PURGE_BATCH)
    const removed = await executor
      .delete(telemetryEvents)
      .where(inArray(telemetryEvents.id, expired))
      .returning({ id: telemetryEvents.id })
    total += removed.length
    if (removed.length < PURGE_BATCH) return total
  }
}

/** 启动时清一次，之后每小时一次，返回停止函数；测试环境返回空操作 */
export function startTelemetryCleanup(log?: FastifyBaseLogger): () => void {
  if (onlineSamplerDisabled()) return () => {}
  let running = false
  const run = () => {
    if (running) return
    running = true
    purgeExpiredTelemetry()
      .catch((error) => log?.warn({ err: error }, "telemetry cleanup failed"))
      .finally(() => {
        running = false
      })
  }
  run()
  const timer = setInterval(run, PURGE_INTERVAL_MS)
  timer.unref()
  return () => clearInterval(timer)
}
