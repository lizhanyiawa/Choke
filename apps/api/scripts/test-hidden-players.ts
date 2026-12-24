/**
 * 隐藏玩家卡与远征尝试记录。用临时 PGlite 数据库。
 *
 *   pnpm test --only hidden-players
 */
import assert from "node:assert/strict"

import { setupTestDb } from "./test-db"

const dropTestDb = await setupTestDb("hidden-players")

const { eq } = await import("drizzle-orm")
const { db } = await import("../src/db/client")
const { cards, users, userCards, battleAttempts } = await import("../src/db/schema")
const { hidePlayer, unhidePlayer, reapplyHidden, listHiddenPlayers, HIDDEN_CARD_NAME } = await import("../src/hidden-players")
const { loadGameplay } = await import("../src/gameplay-stats")

const OSU = 900001
const def = { rarity: "R", job: "warrior", no: 1, total: 1 }
await db.insert(cards).values([
  { ...def, id: `pool-${OSU}`, osuId: OSU, name: "原名", pp: "1234", globalRank: 50, art: "a.png" },
  { ...def, id: `hero-${OSU}`, name: "原名", cardType: "hero" },
])
const find = async (id: string) => (await db.select().from(cards).where(eq(cards.id, id)))[0]!

await hidePlayer(OSU, "本人申请", "admin")
assert.equal((await find(`pool-${OSU}`)).name, HIDDEN_CARD_NAME)
assert.equal((await find(`pool-${OSU}`)).art, null)
assert.equal((await find(`pool-${OSU}`)).hidden, true)
assert.equal((await find(`hero-${OSU}`)).name, "原名", "本体卡不处理")

// 重复隐藏和资料被刷新后重新抹掉，备份都不能变成占位
await hidePlayer(OSU, "", "admin")
await db.update(cards).set({ name: "新名" }).where(eq(cards.id, `pool-${OSU}`))
await reapplyHidden(OSU)
assert.equal((await find(`pool-${OSU}`)).name, HIDDEN_CARD_NAME)
assert.equal((await listHiddenPlayers())[0]!.name, "新名")

await unhidePlayer(OSU)
const restored = await find(`pool-${OSU}`)
assert.deepEqual([restored.name, restored.art, restored.globalRank, restored.hidden], ["新名", "a.png", 50, false])
assert.equal(await unhidePlayer(OSU), null)
console.log("✓ 隐藏与恢复")

await db.insert(users).values({ id: "p", username: "p" })
await db.insert(userCards).values({ userId: "p", cardId: `pool-${OSU}`, serial: 1, level: 80 })
const card = { userCardId: 1, rarity: "R", level: 10, constellation: 0, hero: false, skills: ["ranger_volley"] }
const attempt = { userId: "p", expeditionId: 1, mapId: "m", nodeId: "n", enemyId: "e" }
await db.insert(battleAttempts).values([
  { ...attempt, won: false, cards: [card] },
  { ...attempt, won: true, stars: 2, cards: [{ ...card, level: 20 }] },
])

const stats = await loadGameplay(new Date(Date.now() - 60_000))
assert.equal(stats.owned.rarities.find((row) => row.rarity === "R")!.maxLevel, 1)
assert.deepEqual(
  [stats.afterLoss.followed, stats.afterLoss.trained, stats.afterLoss.swapped, stats.afterLoss.wonNext],
  [1, 1, 0, 1],
)
assert.equal(stats.expedition.battles[0]!.winRate, 0.5)
assert.equal(stats.usage.skills[0]!.picks, 2)
console.log("✓ 玩法统计")

await dropTestDb()
process.exit(0)
