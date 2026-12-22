import type { FastifyReply, FastifyRequest } from "fastify"

import { readSessionUser } from "./auth/guard"
import { rateLimit } from "./auth/rate-limit"

/** 每分钟额度。只防脚本刷量，正常的页面初始化、战斗、聊天远达不到。 */
export const GLOBAL_LIMITS = {
  user: { read: 900, write: 600 },
  anonymous: { read: 600, write: 240 },
} as const

/**
 * 全站兜底限流，用作 onRequest 钩子：登录请求按账号计数（学校 / 公司共用出口 IP 不互相挤占），
 * 未登录按 IP 计数；读和写各一个桶。需要更严的接口另外挂自己的限流。
 */
export function globalRateLimit() {
  const limiter = (kind: "read" | "write") =>
    rateLimit({
      max: (request) => GLOBAL_LIMITS[readSessionUser(request) ? "user" : "anonymous"][kind],
      windowMs: 60_000,
      scope: `global-${kind}`,
      accountOf: readSessionUser,
      ipBucket: false,
    })
  const read = limiter("read")
  const write = limiter("write")

  return async function limit(request: FastifyRequest, reply: FastifyReply) {
    if (request.url === "/health") return
    const isRead = request.method === "GET" || request.method === "HEAD"
    return (isRead ? read : write)(request, reply)
  }
}
