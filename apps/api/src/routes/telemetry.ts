import type { FastifyInstance } from "fastify"

import {
  sanitizeTelemetryEvent,
  telemetryBatchSchema,
  type TelemetryEventInput,
} from "@choke/shared/telemetry"

import { recordTelemetry } from "../telemetry"

export interface TelemetryRouteOptions {
  /** 同一个会话 id 每分钟最多发几次请求 */
  perSessionMax?: number
  /** 全站每分钟最多收几次请求（会话 id 是客户端自己编的，换 id 能绕开上一条，靠这条兜底） */
  globalMax?: number
}

const WINDOW_MS = 60_000
const MAX_KEYS = 5000

/** 进程内固定窗口计数；超限时返回还要等几秒 */
function createWindowCounter(max: number) {
  const hits = new Map<string, { count: number; resetAt: number }>()
  return (key: string, now: number): number | null => {
    if (hits.size > MAX_KEYS) {
      for (const [each, entry] of hits) if (entry.resetAt <= now) hits.delete(each)
      // 清完过期的还是太多：按插入顺序淘汰最老的
      for (const each of hits.keys()) {
        if (hits.size <= MAX_KEYS * 0.8) break
        hits.delete(each)
      }
    }
    let entry = hits.get(key)
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + WINDOW_MS }
      hits.set(key, entry)
    }
    entry.count += 1
    return entry.count <= max ? null : Math.max(1, Math.ceil((entry.resetAt - now) / 1000))
  }
}

/**
 * 匿名 UI 遥测上报。不要求登录，也**不读** cookie / userId / request.ip：
 * 限流只看请求体里的会话 id 和全站总量，所以这里没法也不会把事件和任何人对上号。
 */
export async function telemetryRoutes(app: FastifyInstance, options: TelemetryRouteOptions = {}) {
  const sessionHit = createWindowCounter(options.perSessionMax ?? 30)
  const globalHit = createWindowCounter(options.globalMax ?? 1200)

  app.post("/telemetry/events", { bodyLimit: 32 * 1024 }, async (request, reply) => {
    const { sessionId, events } = telemetryBatchSchema.parse(request.body)

    const now = Date.now()
    const wait = Math.max(sessionHit(sessionId, now) ?? 0, globalHit("*", now) ?? 0)
    if (wait > 0) {
      return reply
        .code(429)
        .header("Retry-After", String(wait))
        .send({ ok: false, error: { code: "rate_limited", message: `请求太频繁，请 ${wait} 秒后再试` } })
    }

    // 坏的事件单独丢掉，同一批里好的照收：新旧前端版本混着跑时不会因为一条不认识的把整批带倒
    const clean: TelemetryEventInput[] = []
    for (const raw of events) {
      const event = sanitizeTelemetryEvent(raw)
      if (event) clean.push(event)
    }
    await recordTelemetry(sessionId, clean)
    return { ok: true, data: { accepted: clean.length, dropped: events.length - clean.length } }
  })
}
