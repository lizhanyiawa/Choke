import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify"

import { SLOW_REQUEST_MS } from "@choke/shared/log-settings"

import { readSessionUser } from "./auth/guard"

const QUIET_ROUTES = new Set(["/health", "/presence/beat"])
const URL_LOG_MAX = 200

function loggableUrl(url: string) {
  // OAuth 回调的 code / state 不进日志
  if (url.startsWith("/auth/osu/callback")) return "/auth/osu/callback"
  return url.length > URL_LOG_MAX ? `${url.slice(0, URL_LOG_MAX)}…` : url
}

/**
 * 每个请求只写一行（Fastify 默认“收到”和“完成”各一行，还带 host、远端端口这些用不上的字段）。
 * 多了 userId，查某个玩家的问题时能直接按它过滤；状态码 ≥ 400 升级为 warn，≥ 500 为 error。
 * 要配合 Fastify 的 LogController({ disableRequestLogging: true }) 使用。
 */
export function registerRequestLog(app: FastifyInstance) {
  // 被刷时 429 会成片出现：每秒最多写一行，带上期间略过的条数
  let limitedLoggedAt = 0
  let limitedSkipped = 0

  const base = (request: FastifyRequest) => {
    const url = loggableUrl(request.url)
    // 匿名遥测的请求不记 IP 和账号，日志里也对不上人
    if (request.url.startsWith("/telemetry/")) return { method: request.method, url }
    return {
      method: request.method,
      url,
      userId: readSessionUser(request) ?? undefined,
      ip: request.ip,
    }
  }

  app.addHook("onResponse", async (request: FastifyRequest, reply: FastifyReply) => {
    const status = reply.statusCode
    // 探活和在线心跳成功时不记：量大且没有排查价值
    if (status < 400 && QUIET_ROUTES.has(request.routeOptions.url ?? "")) return
    let suppressed: number | undefined
    if (status === 429) {
      const now = Date.now()
      if (now - limitedLoggedAt < 1000) {
        limitedSkipped += 1
        return
      }
      limitedLoggedAt = now
      suppressed = limitedSkipped || undefined
      limitedSkipped = 0
    }
    const slow = reply.elapsedTime >= SLOW_REQUEST_MS || undefined
    const level = status >= 500 ? "error" : status >= 400 || slow ? "warn" : "info"
    request.log[level](
      { ...base(request), status, ms: Math.round(reply.elapsedTime * 10) / 10, slow, suppressed },
      "request",
    )
  })

  // 客户端中途断开不会触发 onResponse，单独记一行，免得日志里凭空少请求
  app.addHook("onRequestAbort", async (request: FastifyRequest) => {
    request.log.warn({ ...base(request), aborted: true }, "request aborted")
  })
}
