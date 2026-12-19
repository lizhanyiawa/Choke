/**
 * 匿名遥测的服务端测试：批量上限与校验、坏事件只丢自己、表里不带账号信息、
 * 限流、30 天清理、在线人数采样。用临时 PGlite 数据库，不碰开发库。
 *
 *   pnpm test --only telemetry
 */
import assert from "node:assert/strict"

import { setupTestDb, usingRealPostgres } from "./test-db"

const dropTestDb = await setupTestDb("telemetry")

const { default: Fastify } = await import("fastify")
const { sql } = await import("drizzle-orm")
const { db } = await import("../src/db/client")
const { users, telemetryEvents, onlineSnapshots } = await import("../src/db/schema")
const { handleError } = await import("../src/error-handler")
const { telemetryRoutes } = await import("../src/routes/telemetry")
const { purgeExpiredTelemetry } = await import("../src/telemetry")
const { sampleOnline, startOnlineSampler, onlineSamplerDisabled } = await import("../src/online-sampler")
const { normalizeTelemetryPage } = await import("@choke/shared/telemetry")
const { ONLINE_WINDOW_MS } = await import("@choke/shared/plantation")

const app = Fastify()
app.setErrorHandler(handleError)
await app.register(telemetryRoutes, { perSessionMax: 5, globalMax: 1000 })
await app.ready()

let passed = 0
async function test(name: string, fn: () => Promise<void>) {
  try {
    await fn()
    passed += 1
    console.log(`  ok  ${name}`)
  } catch (error) {
    console.error(`FAIL  ${name}`)
    console.error(error)
    await cleanup()
    process.exit(1)
  }
}

async function cleanup() {
  await app.close().catch(() => {})
  await dropTestDb()
}

let sessionSeq = 0
const newSession = () => `test-session-${String(++sessionSeq).padStart(8, "0")}-abcdef`
const post = async (payload: unknown) => {
  const res = await app.inject({ method: "POST", url: "/telemetry/events", payload: payload as never })
  return { status: res.statusCode, body: res.json() as { ok: boolean; data?: { accepted: number; dropped: number } } }
}
const rowCount = async () => (await db.select().from(telemetryEvents)).length

const view = { type: "page_view", page: "/cards", uiMode: "flat" }

await test("合法事件整批入库，字段都对上", async () => {
  const sessionId = newSession()
  const res = await post({
    sessionId,
    events: [
      view,
      { type: "page_dwell", page: "/cards", uiMode: "flat", durationMs: 4200 },
      { type: "ui_click", page: "/packs", uiMode: "desk", target: "pack.open", meta: { pool: "starter", note: "忽略我" } },
      { type: "funnel_step", page: "/expedition", uiMode: "flat", target: "expedition.start" },
    ],
  })
  assert.equal(res.status, 200)
  assert.deepEqual(res.body.data, { accepted: 4, dropped: 0 })
  const rows = await db.select().from(telemetryEvents)
  assert.equal(rows.length, 4)
  const click = rows.find((row) => row.eventType === "ui_click")
  assert.equal(click?.target, "pack.open")
  assert.deepEqual(click?.meta, { pool: "starter" })
  assert.equal(click?.anonSessionId, sessionId)
  assert.equal(rows.find((row) => row.eventType === "page_dwell")?.durationMs, 4200)
})

await test("表里没有任何账号、IP 相关的列", async () => {
  const result = await db.execute(
    sql`select column_name from information_schema.columns where table_name = 'telemetry_events'`,
  )
  const columns = (Array.isArray(result) ? result : (result as unknown as { rows: unknown[] }).rows).map(
    (row) => (row as { column_name: string }).column_name,
  )
  assert.deepEqual(
    columns.sort(),
    ["anon_session_id", "created_at", "duration_ms", "event_type", "id", "meta", "page", "target", "ui_mode"].sort(),
  )
})

await test("超过 50 条整批拒绝，空批和缺会话 id 也是 400", async () => {
  const before = await rowCount()
  const sessionId = newSession()
  assert.equal((await post({ sessionId, events: Array.from({ length: 51 }, () => view) })).status, 400)
  assert.equal((await post({ sessionId, events: [] })).status, 400)
  assert.equal((await post({ events: [view] })).status, 400)
  assert.equal((await post({ sessionId: "x", events: [view] })).status, 400)
  assert.equal(await rowCount(), before)
  assert.equal((await post({ sessionId: newSession(), events: Array.from({ length: 50 }, () => view) })).status, 200)
})

await test("非法类型、越界时长、非法目标只丢自己，好的照收", async () => {
  const before = await rowCount()
  const res = await post({
    sessionId: newSession(),
    events: [
      view,
      { type: "page_leave", page: "/cards", uiMode: "flat" },
      { type: "page_dwell", page: "/cards", uiMode: "flat", durationMs: -1 },
      { type: "page_dwell", page: "/cards", uiMode: "flat", durationMs: 3_600_001 },
      { type: "page_dwell", page: "/cards", uiMode: "flat" },
      { type: "ui_click", page: "/cards", uiMode: "flat", target: "带 空格 的目标" },
      { type: "ui_click", page: "/cards", uiMode: "flat" },
      { type: "page_view", page: "/cards", uiMode: "tv" },
      { type: "page_dwell", page: "/cards", uiMode: "flat", durationMs: 3_600_000 },
      "垃圾",
      null,
    ],
  })
  assert.equal(res.status, 200)
  assert.deepEqual(res.body.data, { accepted: 2, dropped: 9 })
  assert.equal((await rowCount()) - before, 2)
})

await test("超长字符串截断后仍不超过 64 字符，meta 不收自由文本", async () => {
  const sessionId = newSession()
  await post({
    sessionId,
    events: [
      { type: "ui_click", page: "/cards", uiMode: "flat", target: `a${"b".repeat(200)}`, meta: { filter: "含 空格 的自由文本", rarity: "ssr" } },
    ],
  })
  const [row] = await db.select().from(telemetryEvents).where(sql`anon_session_id = ${sessionId}`)
  assert.ok(row)
  assert.ok((row.target ?? "").length <= 64)
  assert.deepEqual(row.meta, { rarity: "ssr" })
})

await test("页面路径规范化：卡牌 uuid 记成 :id，查询串去掉", async () => {
  assert.equal(normalizeTelemetryPage("/cards/3f2b8c1e-5a4d-4c11-9a3e-0123456789ab?tab=skills"), "/cards/:id")
  assert.equal(normalizeTelemetryPage("/Expedition/"), "/expedition")
  assert.equal(normalizeTelemetryPage("/"), "/")
})

await test("同一个会话 id 超过每分钟上限回 429", async () => {
  const sessionId = newSession()
  for (let i = 0; i < 5; i += 1) assert.equal((await post({ sessionId, events: [view] })).status, 200)
  const res = await app.inject({ method: "POST", url: "/telemetry/events", payload: { sessionId, events: [view] } })
  assert.equal(res.statusCode, 429)
  assert.ok(Number(res.headers["retry-after"]) >= 1)
  assert.equal((await post({ sessionId: newSession(), events: [view] })).status, 200)
})

await test("清理只删 30 天前的事件", async () => {
  await db.delete(telemetryEvents)
  const now = Date.now()
  const day = 24 * 60 * 60 * 1000
  const base = { anonSessionId: newSession(), eventType: "page_view", page: "/cards", uiMode: "flat" }
  await db.insert(telemetryEvents).values([
    { ...base, createdAt: new Date(now - 31 * day) },
    { ...base, createdAt: new Date(now - 45 * day) },
    { ...base, createdAt: new Date(now - 29 * day) },
    { ...base, createdAt: new Date(now) },
  ])
  assert.equal(await purgeExpiredTelemetry(30, now), 2)
  assert.equal(await rowCount(), 2)
  assert.equal(await purgeExpiredTelemetry(30, now), 0)
})

await test("在线采样：只数窗口内、未封存的玩家", async () => {
  const now = Date.now()
  await db.insert(users).values([
    { id: "on-1", username: "on-1", lastSeenAt: new Date(now - 10_000) },
    { id: "on-2", username: "on-2", lastSeenAt: new Date(now - ONLINE_WINDOW_MS + 5_000) },
    { id: "off-1", username: "off-1", lastSeenAt: new Date(now - ONLINE_WINDOW_MS - 5_000) },
    { id: "sealed-1", username: "sealed-1", lastSeenAt: new Date(now), sealedAt: new Date(now) },
  ])
  const sampled = await sampleOnline(now, db, 3)
  assert.deepEqual(sampled, { onlineCount: 2, wsCount: 3 })
  const rows = await db.select().from(onlineSnapshots)
  assert.equal(rows.length, 1)
  assert.equal(rows[0]?.onlineCount, 2)
  assert.equal(rows[0]?.wsCount, 3)
})

await test("测试环境不启动采样定时器", async () => {
  if (usingRealPostgres) return // 真 PostgreSQL 模式没有 PG_DATA_DIR，不去真的起定时器
  assert.equal(onlineSamplerDisabled(), true)
  const stop = startOnlineSampler()
  stop()
})

await cleanup()
console.log(`telemetry: ${passed} passed`)
