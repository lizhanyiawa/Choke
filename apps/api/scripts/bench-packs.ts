/**
 * 开包压测：在真 PostgreSQL 上现建临时库（跑完删掉，不碰开发库），统计开包的 SQL 条数和耗时。
 *
 *   pnpm --filter @choke/api exec tsx scripts/bench-packs.ts [--users 20] [--packs 10] [--cards 40]
 *
 * 不叫 test-*.ts，不会被 pnpm test 自动跑到。连接串取 .env 的 DATABASE_URL 或 TEST_DATABASE_URL。
 */
import fs from "node:fs"
import path from "node:path"
import { performance } from "node:perf_hooks"

const args = process.argv.slice(2)
const numArg = (name: string, fallback: number) => {
  const at = args.indexOf(`--${name}`)
  return at >= 0 ? Math.floor(Number(args[at + 1])) : fallback
}
const USERS = numArg("users", 20)
const PACKS_EACH = numArg("packs", 10)
const CARDS = numArg("cards", 40) // 每个稀有度几张卡定义，越少并发时撞同一张卡越多

const envFile = path.resolve(import.meta.dirname, "../../../.env")
if (fs.existsSync(envFile)) process.loadEnvFile(envFile)
const adminUrl = process.env.TEST_DATABASE_URL?.trim() || process.env.DATABASE_URL?.trim()
if (!adminUrl) {
  console.error("缺少 DATABASE_URL（.env）或 TEST_DATABASE_URL，没法连真 PostgreSQL。")
  process.exit(1)
}
process.env.TEST_DATABASE_URL = adminUrl

const { setupTestDb } = await import("./test-db")
const dropTestDb = await setupTestDb("bench-packs")

const { db, sql: pg } = await import("../src/db/client")
const { openPack, openPackBatch } = await import("../src/gacha/open")
const { RARITY_ORDER } = await import("../src/gacha/pools")
if (!pg) throw new Error("压测必须跑在真 PostgreSQL 上")

// drizzle 的事务会用同一份 options 新建 session，两处都挂上才数得全
let queries = 0
const logger = { logQuery: () => void (queries += 1) }
const session = (db as unknown as { session: { logger: unknown; options: { logger?: unknown } } }).session
session.logger = logger
session.options.logger = logger

const rarities = RARITY_ORDER.map((r) => `'${r}'`).join(",")
await pg.unsafe(`
  insert into cards (id, name, rarity, job, no, total, card_type)
  select 'bench-' || r || '-' || g, '压测卡', r, 'warrior', g, 40, 'pool'
  from unnest(array[${rarities}]) r, generate_series(1, ${CARDS}) g`)
await pg.unsafe(`
  insert into users (id, username, email, osu_id, tutorial_done)
  select 'bench-' || g, 'BenchUser' || g, 'bench-' || g || '@test.local', 9000000 + g, true
  from generate_series(1, ${USERS + 2}) g`)
await pg.unsafe(`
  insert into user_packs (user_id, pool, count)
  select 'bench-' || g, 'normal', 1000 from generate_series(1, ${USERS + 2}) g`)
await pg.unsafe("analyze")

async function measure(label: string, run: () => Promise<unknown>) {
  queries = 0
  const started = performance.now()
  await run()
  console.log(`${label}：${queries} 条 SQL，${(performance.now() - started).toFixed(0)}ms`)
}

try {
  await openPack("bench-1", "normal") // 预热卡池缓存和连接
  await measure("单开 1 包", () => openPack("bench-1", "normal"))
  await measure("连开 50 包", () => openPackBatch(`bench-${USERS + 1}`, "normal", 50))
  for (const round of [1, 2]) await measure(`${USERS} 人同时连开 ${PACKS_EACH} 包（第 ${round} 轮）`, async () => {
    const times = await Promise.all(
      Array.from({ length: USERS }, async (_, i) => {
        const started = performance.now()
        await openPackBatch(`bench-${i + 1}`, "normal", PACKS_EACH)
        return performance.now() - started
      }),
    )
    times.sort((a, b) => a - b)
    console.log(`  每人耗时 p50 ${times[Math.floor(times.length / 2)]!.toFixed(0)}ms，最慢 ${times.at(-1)!.toFixed(0)}ms`)
  })
} finally {
  await dropTestDb()
}
