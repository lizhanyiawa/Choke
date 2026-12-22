/** 后台日志接口：权限、异常记录的读取与合并。用临时数据库和临时日志目录 */
import assert from "node:assert/strict"
import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"

import { setupTestDb } from "./test-db"

const dir = mkdtempSync(path.join(tmpdir(), "choke-admin-log-"))
process.env.LOG_DIR = dir

const dropTestDb = await setupTestDb("admin-logs")

const { default: Fastify } = await import("fastify")
const { default: cookie } = await import("@fastify/cookie")
const { db } = await import("../src/db/client")
const { users } = await import("../src/db/schema")
const { makeSession, COOKIE_NAME } = await import("../src/auth/osu")
const { adminLogRoutes } = await import("../src/routes/admin-logs")

const app = Fastify()
await app.register(cookie)
await app.register(adminLogRoutes)

try {
  await db.insert(users).values([
    { id: "boss", username: "boss", isAdmin: true },
    { id: "p1", username: "p1" },
  ])
  const get = (userId: string | null) =>
    app.inject({ url: "/admin/logs/issues", headers: userId ? { cookie: `${COOKIE_NAME}=${makeSession(userId)}` } : {} })

  assert.equal((await get(null)).statusCode, 401)
  assert.equal((await get("p1")).statusCode, 403)
  console.log("  ok  只有管理员能看")

  const lines = [
    { level: 40, time: 1, msg: "older" },
    { level: 50, time: 2, reqId: "req-1", msg: "unhandled server error", err: { message: "boom" } },
    { level: 50, time: 3, reqId: "req-1", msg: "request", method: "GET", url: "/x", status: 500, ip: "1.2.3.4" },
  ]
  writeFileSync(path.join(dir, "issue-2026-12-22.log"), `${lines.map((line) => JSON.stringify(line)).join("\n")}\n半截`)

  const { issues } = (await get("boss")).json().data
  assert.equal(issues.length, 2)
  assert.equal(issues[0].url, "/x")
  assert.equal(issues[0].error, "boom")
  assert.equal(issues[0].ip, undefined)
  assert.equal(issues[1].message, "older")
  console.log("  ok  新的在前，堆栈并到请求上，不带 IP")
} finally {
  await app.close()
  await dropTestDb()
  rmSync(dir, { recursive: true, force: true })
}
