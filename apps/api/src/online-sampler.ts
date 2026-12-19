import { and, count, gte, isNull } from "drizzle-orm"
import type { FastifyBaseLogger } from "fastify"

import { ONLINE_WINDOW_MS } from "@choke/shared/plantation"

import { chatHub } from "./chat/hub"
import { db } from "./db/client"
import { onlineSnapshots, users } from "./db/schema"
import type { Tx } from "./tx"

/** 每 5 分钟采一次 */
export const ONLINE_SAMPLE_INTERVAL_MS = 5 * 60_000

/**
 * 采一次样：online_count 和玩家列表同口径（最后在线在窗口内、没被封存），
 * ws_count 是聊天 WebSocket 当前连着的人数（只在本进程内存里，多实例时是本实例的数）。
 */
export async function sampleOnline(
  now: number = Date.now(),
  executor: Tx | typeof db = db,
  wsCount: number = chatHub.connectedUsers(),
) {
  const [row] = await executor
    .select({ n: count() })
    .from(users)
    .where(and(isNull(users.sealedAt), gte(users.lastSeenAt, new Date(now - ONLINE_WINDOW_MS))))
  const onlineCount = row?.n ?? 0
  await executor.insert(onlineSnapshots).values({ onlineCount, wsCount, sampledAt: new Date(now) })
  return { onlineCount, wsCount }
}

/** 测试环境（NODE_ENV=test，或测试脚本设的临时 PGlite 目录）不启动定时器，免得单测收不了尾 */
export function onlineSamplerDisabled(): boolean {
  return process.env.NODE_ENV === "test" || Boolean(process.env.PG_DATA_DIR?.trim())
}

/** 启动定时采样，返回停止函数（关服务时调）；测试环境返回空操作 */
export function startOnlineSampler(log?: FastifyBaseLogger): () => void {
  if (onlineSamplerDisabled()) return () => {}
  let running = false
  const timer = setInterval(() => {
    // 上一次还没写完就跳过这一轮，免得数据库慢的时候越堆越多
    if (running) return
    running = true
    sampleOnline()
      .catch((error) => log?.warn({ err: error }, "online sample failed"))
      .finally(() => {
        running = false
      })
  }, ONLINE_SAMPLE_INTERVAL_MS)
  timer.unref()
  return () => clearInterval(timer)
}
