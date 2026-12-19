/**
 * 清空所有玩家与遥测数据，保留卡牌定义（cards）和迁移记录。
 *
 *   pnpm --filter @choke/api exec tsx scripts/reset-players.ts --yes
 *
 * 会清空：除 cards 与迁移表之外的全部 public 表，并重置自增序列（users.public_id 等）
 * 不会动：cards（含 20 万静态卡池主数据）
 */
import { sql } from "drizzle-orm"

import { db } from "../src/db/client"

if (!process.argv.includes("--yes")) {
  console.error("这会删除所有玩家数据。确认后加 --yes 再运行。")
  process.exit(1)
}

const PRESERVED = new Set(["cards", "schema_migrations", "__drizzle_migrations"])

function rowsOf<T>(result: unknown): T[] {
  if (Array.isArray(result)) return result as T[]
  return ((result as { rows?: T[] } | null | undefined)?.rows ?? []) as T[]
}

const tableResult = await db.execute(sql.raw(`
  SELECT tablename
  FROM pg_tables
  WHERE schemaname = 'public'
  ORDER BY tablename
`))
const allTables = rowsOf<{ tablename: string }>(tableResult)
  .map((r) => r.tablename)
  .filter((name) => !PRESERVED.has(name))

async function countOf(table: string): Promise<number> {
  const result = await db.execute(sql.raw(`SELECT count(*)::int AS count FROM "${table}"`))
  const rows = rowsOf<{ count: number }>(result)
  return Number(rows[0]?.count ?? 0)
}

const beforeCounts = new Map<string, number>()
for (const table of allTables) {
  beforeCounts.set(table, await countOf(table))
}

if (allTables.length > 0) {
  const quoted = allTables.map((t) => `"${t}"`).join(", ")
  await db.execute(sql.raw(`TRUNCATE TABLE ${quoted} RESTART IDENTITY CASCADE`))
}
await db.execute(sql.raw("ALTER SEQUENCE IF EXISTS users_public_id_seq RESTART WITH 1"))

for (const table of allTables) {
  const before = beforeCounts.get(table) ?? 0
  const after = await countOf(table)
  if (before > 0 || after > 0) {
    console.log(`  ${table.padEnd(24)} ${before} → ${after}`)
  }
}

console.log(`玩家数据已清空（共清理 ${allTables.length} 张表）；cards 保留 ${await countOf("cards")} 张。`)
process.exit(0)
