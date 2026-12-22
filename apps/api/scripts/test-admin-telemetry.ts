/**
 * 数据监控后台的服务端测试：权限（401 / 403）、空库兜底、注入模拟数据后的聚合、
 * 窗口过滤、非法窗口参数、清理接口。用临时 PGlite 数据库，不碰开发库。
 *
 *   pnpm test --only admin-telemetry
 */
import assert from "node:assert/strict"

import { setupTestDb } from "./test-db"

const dropTestDb = await setupTestDb("admin-telemetry")

const { eq } = await import("drizzle-orm")
const { default: Fastify } = await import("fastify")
const { default: cookie } = await import("@fastify/cookie")
const { db } = await import("../src/db/client")
const { users, packOpenings, ledgerEntries, telemetryEvents, onlineSnapshots } = await import("../src/db/schema")
const { makeSession, COOKIE_NAME } = await import("../src/auth/osu")
const { handleError } = await import("../src/error-handler")
const { adminTelemetryRoutes } = await import("../src/routes/admin-telemetry")
const { bucketKeys } = await import("../src/telemetry-overview")
type Overview = Awaited<ReturnType<typeof import("../src/telemetry-overview").buildOverview>>

const app = Fastify()
app.setErrorHandler(handleError)
await app.register(cookie)
await app.register(adminTelemetryRoutes)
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

const call = async (userId: string | null, method: "GET" | "POST", url: string, payload?: object) => {
  const res = await app.inject({
    method,
    url,
    payload,
    headers: userId ? { cookie: `${COOKIE_NAME}=${makeSession(userId)}` } : {},
  })
  return { status: res.statusCode, body: res.json() as { ok: boolean; data: never; error?: { code: string } } }
}
const overview = async (range?: string) => {
  const res = await call("boss", "GET", `/admin/telemetry/overview${range ? `?range=${range}` : ""}`)
  assert.equal(res.status, 200)
  return res.body.data as unknown as Overview
}

const MIN = 60_000
const HOUR = 60 * MIN
const DAY = 24 * HOUR
const now = Date.now()
const ago = (ms: number) => new Date(now - ms)

await db.insert(users).values({ id: "boss", username: "boss", isAdmin: true })
await db.insert(users).values({ id: "p1", username: "p1" })

console.log("admin telemetry tests")

await test("未登录 401，不是管理员 403", async () => {
  for (const [method, url] of [
    ["GET", "/admin/telemetry/overview"],
    ["POST", "/admin/telemetry/cleanup"],
    ["GET", "/admin/telemetry/settings"],
    ["POST", "/admin/telemetry/settings"],
  ] as const) {
    assert.equal((await call(null, method, url)).status, 401, `${url} 未登录`)
    const denied = await call("p1", method, url)
    assert.equal(denied.status, 403, `${url} 普通玩家`)
    assert.equal(denied.body.error?.code, "forbidden")
  }
})

await test("非法窗口参数 400，默认窗口 7d", async () => {
  assert.equal((await call("boss", "GET", "/admin/telemetry/overview?range=1y")).status, 400)
  assert.equal((await overview()).range, "7d")
})

await test("空库：四个板块都能返回，没有除零和 NaN", async () => {
  await db.delete(users).where(eq(users.id, "p1"))
  for (const range of ["24h", "7d", "30d"]) {
    const data = await overview(range)
    assert.equal(data.online.series.length, 0)
    assert.equal(data.online.windowPeak, 0)
    assert.equal(data.online.allTimePeak, null)
    assert.equal(data.online.users.total, 1)
    assert.equal(data.online.now.ws, 0)
    const all = data.gacha.pools[0]
    assert.equal(all.pool, "all")
    assert.equal(all.sampleCards, 0)
    for (const rarity of all.rarities) {
      assert.equal(rarity.actual, 0)
      assert.equal(rarity.actualRate, 0)
      assert.equal(rarity.deviation, null)
      assert.equal(rarity.z, null)
    }
    assert.equal(all.mirror.actualRate, 0)
    assert.equal(data.economy.kinds.coins.inflow, 0)
    assert.equal(data.economy.kinds.coins.net, 0)
    assert.ok(data.economy.kinds.coins.daily.every((point) => point.inflow === 0 && point.outflow === 0))
    assert.equal(data.telemetry.totals.sessions, 0)
    assert.equal(data.telemetry.pages.length, 0)
    assert.equal(data.telemetry.clicks.length, 0)
    for (const funnel of data.telemetry.funnels) assert.ok(funnel.steps.every((step) => step.sessions === 0))
    assert.ok(!JSON.stringify(data).includes("NaN"))
  }
})

// ───────────── 注入模拟数据 ─────────────
await db.insert(users).values([
  { id: "o1", username: "o1", osuId: 1001, lastSeenAt: ago(MIN) },
  { id: "e1", username: "e1", email: "e1@example.com", lastSeenAt: ago(3 * HOUR) },
  { id: "g1", username: "g1", lastSeenAt: ago(10 * DAY), createdAt: ago(10 * DAY) },
  { id: "sealed", username: "sealed", lastSeenAt: ago(MIN), sealedAt: ago(DAY) },
])

const drawn = (rarities: string[], extra: Record<number, object> = {}) =>
  rarities.map((rarity, index) => ({ cardId: `c-${rarity}-${index}`, rarity, foil: false, ...extra[index] }))

await db.insert(packOpenings).values([
  { userId: "o1", pool: "normal", count: 1, seed: "1", pityBefore: 0, pityAfter: 0, createdAt: ago(HOUR),
    results: drawn(["C", "C", "UC", "R", "Prismatic"]) },
  { userId: "o1", pool: "normal", count: 1, seed: "2", pityBefore: 0, pityAfter: 0, createdAt: ago(2 * HOUR),
    results: drawn(["C", "UC", "UC", "E", "C"]) },
  { userId: "o1", pool: "normal", count: 1, seed: "3", pityBefore: 0, pityAfter: 0, createdAt: ago(3 * DAY),
    results: drawn(["C", "C", "C", "C", "C"]) },
  { userId: "e1", pool: "starter", count: 1, seed: "4", pityBefore: 0, pityAfter: 0, createdAt: ago(HOUR),
    results: drawn(["C", "C", "C", "C", "L"], { 4: { guaranteed: true } }) },
])

await db.insert(ledgerEntries).values([
  { userId: "o1", kind: "coins", delta: 100, source: "mail-claim", createdAt: ago(HOUR) },
  { userId: "o1", kind: "coins", delta: 50, source: "expedition", createdAt: ago(2 * HOUR) },
  { userId: "o1", kind: "coins", delta: -30, source: "fuse", createdAt: ago(2 * DAY) },
  { userId: "o1", kind: "coins", delta: -40, source: "fuse", createdAt: ago(40 * DAY) },
  { userId: "o1", kind: "coins", delta: 7, source: "mystery-source", createdAt: ago(HOUR) },
  { userId: "o1", kind: "pack", ref: "normal", delta: -1, source: "pack-open", sourceRef: "normal", createdAt: ago(HOUR) },
  { userId: "o1", kind: "card", ref: "mirror-1", delta: 1, source: "pack-open", sourceRef: "normal", createdAt: ago(HOUR) },
  { userId: "o1", kind: "card", ref: "c-C-0", delta: 1, source: "pack-open", sourceRef: "normal", createdAt: ago(HOUR) },
])

await db.insert(onlineSnapshots).values([
  { onlineCount: 3, wsCount: 2, sampledAt: ago(10 * MIN) },
  { onlineCount: 7, wsCount: 5, sampledAt: ago(5 * MIN) },
  { onlineCount: 20, wsCount: 10, sampledAt: ago(40 * DAY) },
])

const event = (
  anonSessionId: string,
  eventType: string,
  page: string,
  extra: { target?: string; durationMs?: number; uiMode?: string; createdAt?: Date } = {},
) => ({ anonSessionId, eventType, page, uiMode: "flat", createdAt: ago(HOUR), ...extra })

await db.insert(telemetryEvents).values([
  event("s1", "page_view", "/packs"),
  event("s1", "page_dwell", "/packs", { durationMs: 10_000 }),
  event("s1", "ui_click", "/packs", { target: "pack.open" }),
  event("s2", "page_view", "/packs", { uiMode: "desk" }),
  event("s2", "page_dwell", "/packs", { durationMs: 20_000, uiMode: "desk" }),
  event("s3", "page_view", "/cards"),
  event("s3", "ui_click", "/cards", { target: "card.level_up" }),
  event("old", "page_view", "/home", { createdAt: ago(40 * DAY) }),
])

await test("在线与用户：实时在线、历史峰值、用户盘子、登录方式", async () => {
  const data = (await overview("7d")).online
  assert.equal(data.now.online, 2, "boss 与 o1 在两分钟内，封存账号不算")
  assert.equal(data.now.ws, 0)
  assert.deepEqual(data.series.map((point) => point.online), [3, 7])
  assert.equal(data.resolution, "5m")
  assert.equal(data.windowPeak, 7)
  assert.equal(data.allTimePeak?.online, 20, "历史峰值不受窗口限制")
  assert.equal(data.users.total, 4, "封存账号不计入总数")
  assert.equal(data.users.newInRange, 3, "g1 十天前注册，不在 7d 里")
  assert.equal(data.users.active24h, 3)
  assert.equal(data.users.active7d, 3)
  assert.deepEqual(data.users.loginMix, { osu: 1, email: 1, guest: 2 })

  const month = (await overview("30d")).online
  assert.equal(month.resolution, "1h", "30d 按小时聚合")
  assert.equal(month.windowPeak, 7)
  assert.equal(month.users.newInRange, 4)
  assert.equal((await overview("24h")).online.users.newInRange, 3)
})

await test("抽卡：按卡池汇总出货数、占比、理论值和样本量", async () => {
  const data = (await overview("7d")).gacha
  const normal = data.pools.find((pool) => pool.pool === "normal")!
  assert.equal(normal.openings, 3)
  assert.equal(normal.sampleCards, 15)
  const rarity = (name: string) => normal.rarities.find((each) => each.rarity === name)!
  assert.equal(rarity("C").actual, 9)
  assert.equal(rarity("UC").actual, 3)
  assert.equal(rarity("Prismatic").actual, 1)
  assert.ok(Math.abs(rarity("Prismatic").theoryRate! - 0.0006) < 1e-9)
  assert.ok(Math.abs(rarity("Prismatic").actualRate - 1 / 15) < 1e-9)
  assert.ok(rarity("Prismatic").deviation! > 0)
  assert.equal(normal.mirror.actual, 1)
  assert.ok(Math.abs(normal.mirror.actualRate - 1 / 3) < 1e-9)
  assert.equal(normal.mirror.theoryRate, 0.015)

  const starter = data.pools.find((pool) => pool.pool === "starter")!
  assert.equal(starter.guaranteed, 1)

  const all = data.pools[0]
  assert.equal(all.openings, 4)
  assert.equal(all.sampleCards, 20)

  const day = (await overview("24h")).gacha.pools.find((pool) => pool.pool === "normal")!
  assert.equal(day.openings, 2, "三天前那次不在 24h 窗口里")
  assert.equal(day.sampleCards, 10)
  assert.deepEqual(
    data.pools.map((pool) => pool.pool).slice(1, 8),
    ["normal", "golden", "radiant", "sky", "prism", "bulk", "starter"].filter((id) => data.pools.some((p) => p.pool === id)),
  )
})

await test("经济：按种类和来源汇总流入流出，按天分桶，存量快照", async () => {
  const data = (await overview("7d")).economy
  assert.ok(!("card" in data.kinds), "卡牌流水不算经济")
  const coins = data.kinds.coins
  assert.equal(coins.inflow, 157)
  assert.equal(coins.outflow, 30, "40 天前那笔不在窗口里")
  assert.equal(coins.net, 127)
  assert.equal(coins.daily.length, 8)
  assert.equal(coins.daily.reduce((sum, point) => sum + point.inflow, 0), 157)
  assert.equal(coins.daily.reduce((sum, point) => sum + point.outflow, 0), 30)
  assert.deepEqual(coins.sources.map((source) => source.source), ["mail-claim", "expedition", "fuse", "mystery-source"])
  assert.equal(coins.sources[0].label, "邮件领取")
  assert.equal(coins.sources[3].label, "mystery-source", "没登记的来源直接显示原名")
  assert.equal(data.kinds.pack.outflow, 1)
  assert.equal(data.stock.coins, 400, "4 个未封存账号，每人初始 100")
  assert.equal(data.accounts, 4)

  const hourly = await overview("24h")
  assert.equal(hourly.economy.bucket, "hour")
  assert.equal(hourly.economy.kinds.coins.daily.length, 25)
  assert.equal(hourly.economy.kinds.coins.outflow, 0)
})

await test("UI 遥测：页面停留、点击排行、flat/desk 占比、漏斗", async () => {
  const data = (await overview("7d")).telemetry
  assert.equal(data.totals.sessions, 3, "40 天前的事件不在窗口里")
  const packs = data.pages.find((page) => page.page === "/packs")!
  assert.equal(packs.views, 2)
  assert.equal(packs.sessions, 2)
  assert.equal(packs.avgMs, 15_000)
  assert.equal(packs.maxMs, 20_000)
  assert.deepEqual(
    data.clicks.map((click) => [click.target, click.clicks]),
    [["card.level_up", 1], ["pack.open", 1]],
  )
  const flat = data.uiModes.find((item) => item.mode === "flat")!
  const desk = data.uiModes.find((item) => item.mode === "desk")!
  assert.equal(flat.sessions, 2)
  assert.equal(desk.sessions, 1)

  const steps = (id: string) => data.funnels.find((funnel) => funnel.id === id)!.steps.map((step) => step.sessions)
  assert.deepEqual(steps("pack"), [3, 2, 1])
  assert.deepEqual(steps("grow"), [3, 1, 1])
  assert.deepEqual(steps("expedition"), [3, 0, 0])
})

await test("bucketKeys 窗口覆盖的桶数固定，按北京时间", async () => {
  assert.equal(bucketKeys(now - 7 * DAY, now, "day").length, 8)
  assert.equal(bucketKeys(now - DAY, now, "hour").length, 25)
  assert.deepEqual(bucketKeys(Date.UTC(2026, 0, 1, 15, 30), Date.UTC(2026, 0, 1, 16, 30), "day"), ["2026-01-01", "2026-01-02"])
})

await test("清理接口：只删 30 天前的遥测，返回条数，重复调用是 0", async () => {
  const first = await call("boss", "POST", "/admin/telemetry/cleanup")
  assert.equal(first.status, 200)
  assert.equal((first.body.data as { removed: number }).removed, 1)
  assert.equal((await db.select().from(telemetryEvents)).length, 7)
  const second = await call("boss", "POST", "/admin/telemetry/cleanup")
  assert.equal((second.body.data as { removed: number }).removed, 0)
})

await test("保存天数：默认 30，改短后立即清理并记住，超范围 400", async () => {
  const url = "/admin/telemetry/settings"
  const days = async () => ((await call("boss", "GET", url)).body.data as { retentionDays: number }).retentionDays
  assert.equal(await days(), 30)
  for (const retentionDays of [0, 181, 1.5]) {
    assert.equal((await call("boss", "POST", url, { retentionDays })).status, 400)
  }
  await db.insert(telemetryEvents).values({ anonSessionId: "old", eventType: "page_view", page: "/", uiMode: "flat", createdAt: ago(10 * DAY) })
  const saved = await call("boss", "POST", url, { retentionDays: 7 })
  assert.ok((saved.body.data as { removed: number }).removed >= 1)
  assert.equal(await days(), 7)
  const cleaned = await call("boss", "POST", "/admin/telemetry/cleanup")
  assert.equal((cleaned.body.data as { retentionDays: number }).retentionDays, 7)
})

await cleanup()
console.log(`admin-telemetry: ${passed} passed`)
