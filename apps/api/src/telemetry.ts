import { inArray, lt } from "drizzle-orm"

import {
  TELEMETRY_RETENTION_DAYS,
  type TelemetryEventInput,
} from "@choke/shared/telemetry"

import { db } from "./db/client"
import { telemetryEvents } from "./db/schema"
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

/**
 * 删掉超过保留天数（默认 30 天）的遥测事件，返回删了多少行。
 * 分批删，每批一条短事务，数据多的时候也不会长时间锁表。
 * 目前没有谁定时调它，留给以后的定时任务或后台按钮。
 */
export async function purgeExpiredTelemetry(
  retentionDays: number = TELEMETRY_RETENTION_DAYS,
  now: number = Date.now(),
  executor: Tx | typeof db = db,
): Promise<number> {
  const cutoff = new Date(now - retentionDays * 24 * 60 * 60 * 1000)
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
