/** 兜底限流、公共缓存头和日志降噪。不连数据库。 */
import assert from "node:assert/strict"
import { Writable } from "node:stream"

import cookie from "@fastify/cookie"
import Fastify, { LogController } from "fastify"

const { COOKIE_NAME, makeSession } = await import("../src/auth/osu")
const { handleError } = await import("../src/error-handler")
const { GLOBAL_LIMITS, globalRateLimit } = await import("../src/global-rate-limit")
const { publicCache } = await import("../src/public-cache")
const { registerRequestLog } = await import("../src/request-log")

const lines: Record<string, unknown>[] = []
const app = Fastify({
  logger: {
    stream: new Writable({
      write(chunk, _encoding, callback) {
        lines.push(JSON.parse(String(chunk)))
        callback()
      },
    }),
  },
  logController: new LogController({ disableRequestLogging: true }),
})
registerRequestLog(app)
app.setErrorHandler(handleError)
await app.register(cookie)
app.addHook("onRequest", globalRateLimit())
app.get("/health", async () => ({ ok: true }))
app.get("/a", async () => ({ ok: true }))
app.get("/b", async () => ({ ok: true }))
app.post("/a", async () => ({ ok: true }))
app.get("/public", async (_request, reply) => {
  publicCache(reply)
  return { ok: true }
})
app.get("/sealed", async (_request, reply) => {
  reply.header("Cache-Control", "no-store")
  publicCache(reply)
  return { ok: true }
})
app.get("/boom", async () => {
  throw new Error(`Failed query: select 1\nparams: secret@example.com,${"x".repeat(5000)}`)
})

const headersOf = (userId: string) => ({ cookie: `${COOKIE_NAME}=${makeSession(userId)}` })
const get = (url: string, headers = {}, remoteAddress = "10.0.0.1") =>
  app.inject({ method: "GET", url, headers, remoteAddress })

assert.equal((await get("/public")).headers["cache-control"], "public, max-age=60, s-maxage=300")
assert.equal((await get("/sealed")).headers["cache-control"], "no-store")
console.log("  ok  公共缓存头，已定过缓存策略的响应不覆盖")

lines.length = 0
await get("/health")
assert.equal(lines.length, 0, "探活成功不记日志")
assert.equal((await get("/boom")).statusCode, 500)
const logged = JSON.stringify(lines)
assert.ok(logged.includes("Failed query: select 1"))
assert.ok(!logged.includes("secret@example.com"), "SQL 参数不进日志")
console.log("  ok  探活降噪，错误日志不带 SQL 参数")

const ip = "10.0.0.2"
for (let i = 0; i < GLOBAL_LIMITS.anonymous.read; i += 1) {
  assert.equal((await get(i % 2 ? "/a" : "/b", {}, ip)).statusCode, 200)
}
lines.length = 0
const limited = await get("/a", {}, ip)
assert.equal(limited.statusCode, 429)
assert.equal(limited.json().error.code, "rate_limited")
assert.ok(Number(limited.headers["retry-after"]) > 0)
await get("/a", {}, ip)
assert.equal(lines.length, 1, "成片的 429 每秒只记一行")
assert.equal((await get("/health", {}, ip)).statusCode, 200, "探活不限流")
assert.equal((await app.inject({ method: "POST", url: "/a", remoteAddress: ip })).statusCode, 200, "读写分桶")
assert.equal((await get("/a", headersOf("alice"), ip)).statusCode, 200, "登录账号不受同出口 IP 影响")
console.log("  ok  未登录按 IP 跨路由合并计数，读写分开")

for (let i = 0; i < GLOBAL_LIMITS.user.read; i += 1) await get("/a", headersOf("bob"), "10.0.0.3")
assert.equal((await get("/a", headersOf("bob"), "10.0.0.4")).statusCode, 429, "换 IP 仍按账号计数")
assert.equal((await get("/a", headersOf("carol"), "10.0.0.3")).statusCode, 200)
console.log("  ok  登录后按账号计数")

await app.close()
