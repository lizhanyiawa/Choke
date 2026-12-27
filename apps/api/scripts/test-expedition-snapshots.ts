/**
 * 远征快照（3 槽位）、获胜后重打本战（凹星级）、主线星级独立去重测试。
 *
 *   pnpm --filter @choke/api exec tsx scripts/test-expedition-snapshots.ts
 */
import assert from "node:assert/strict"

import { rollRewardTable } from "@choke/shared/expedition/loot"
import type { RewardTable } from "@choke/shared/expedition/content"

import { setupTestDb } from "./test-db"

const dropTestDb = await setupTestDb("expedition-snapshots")

const { eq } = await import("drizzle-orm")
const { db } = await import("../src/db/client")
const { cards, expeditionBattles, expeditions, userCards, users } = await import("../src/db/schema")
const { loadSnapshot, moveTo, retryBattle, saveSnapshot, startExpedition, chooseLineup } = await import(
  "../src/expedition/service"
)
const { WORLD_CONTENT } = await import("../src/content")
const { installTestWorldFixtures } = await import("./lib/test-fixtures")
installTestWorldFixtures()

let passed = 0
async function test(name: string, fn: () => Promise<void> | void) {
  await fn()
  passed += 1
  console.log(`  ok  ${name}`)
}

const SAMPLE_TABLE: RewardTable = {
  fixed: { coins: 100, expPool: 500, packs: [{ pool: "normal", count: 1 }] },
  starBonus: {
    "1": { coins: 50, expPool: 200 },
    "2": { coins: 80, expPool: 300, packs: [{ pool: "golden", count: 1 }] },
    "3": { expPool: 500, packs: [{ pool: "prism", count: 1 }] },
  },
}

await test("主线星级去重：已领星档和重复通关仅保留经验，剥离金币与卡包", () => {
  const firstRun = rollRewardTable(SAMPLE_TABLE, { seed: "s1", stream: "n1", stars: 2 })
  assert.equal(firstRun.coins, 230)
  assert.equal(firstRun.expPool, 1000)
  assert.equal(firstRun.packs?.length, 2)

  // 二周目重打同一场并拿到 3 星（1、2 星已领过，仅 3 星首次解锁；fixed 也只留经验）
  const secondRun = rollRewardTable(SAMPLE_TABLE, {
    seed: "s1",
    stream: "n1",
    stars: 3,
    claimedStarMask: 0b011,
    repeatMainRun: true,
  })
  assert.equal(secondRun.coins ?? 0, 0)
  assert.equal(secondRun.expPool, 1500)
  assert.deepEqual(secondRun.packs, [{ pool: "prism", count: 1 }])

  // 三周目用更高威胁度（1.55x）重打：fixed 金币与卡包补全差额（100->155 补 55；1->2 补 1），经验按 1.55x 全额给
  const higherThreatRun = rollRewardTable(SAMPLE_TABLE, {
    seed: "s1",
    stream: "n1",
    stars: 3,
    lootMult: 1.55,
    prevLootMult: 1,
    claimedStarMask: 0b111,
    repeatMainRun: true,
  })
  assert.equal(higherThreatRun.coins, 55)
  assert.deepEqual(higherThreatRun.packs, [{ pool: "normal", count: 1 }])
  assert.equal(higherThreatRun.expPool, Math.round(500 * 1.55) + 200 + 300 + 500)

  // 同等威胁度（1.55x）再刷：不再补发任何金币与卡包，只留经验
  const sameThreatAgain = rollRewardTable(SAMPLE_TABLE, {
    seed: "s1",
    stream: "n1",
    stars: 3,
    lootMult: 1.55,
    prevLootMult: 1.55,
    claimedStarMask: 0b111,
    repeatMainRun: true,
  })
  assert.equal(sameThreatAgain.coins ?? 0, 0)
  assert.equal(sameThreatAgain.packs?.length ?? 0, 0)
})

await test("3 槽位快照存档/读档 + 战斗中禁存 + 胜后重打回滚", async () => {
  const userId = "snap-user-1"
  await db.insert(users).values({
    id: userId,
    username: "snap-tester",
    tutorialDone: true,
  })
  await db.insert(cards).values([
    { id: "snap-card-1", name: "Snap Card 1", rarity: "E", job: "warrior", no: 1, total: 10 },
    { id: "snap-card-2", name: "Snap Card 2", rarity: "E", job: "mage", no: 2, total: 10 },
    { id: "snap-card-3", name: "Snap Card 3", rarity: "E", job: "tank", no: 3, total: 10 },
    { id: "snap-card-4", name: "Snap Card 4", rarity: "E", job: "support", no: 4, total: 10 },
  ])
  const ucs = await db
    .insert(userCards)
    .values([
      { userId, cardId: "snap-card-1", level: 20 },
      { userId, cardId: "snap-card-2", level: 20 },
      { userId, cardId: "snap-card-3", level: 20 },
      { userId, cardId: "snap-card-4", level: 20 },
    ])
    .returning({ id: userCards.id })
  const cardIds = ucs.map((r) => r.id)

  const mapId = "story-prologue"
  const map = WORLD_CONTENT.maps[mapId]!
  const view0 = await startExpedition(userId, {
    mapId,
    cardIds,
    allocation: { slots: 4, apUpgrade: false, swapUnlockTurn: 8 },
  })

  // 在起点存槽位 1
  const saved1 = await saveSnapshot(userId, 1)
  assert.equal(saved1.snapshots?.length, 1)
  assert.equal(saved1.snapshots?.[0]?.slot, 1)

  // 读不存在的槽位 3 应失败
  await assert.rejects(() => loadSnapshot(userId, 3), /还没有保存快照/)

  // 走到下一个节点（如果是战斗节点，模拟正在战斗中时不能存快照）
  const nextId = view0.availableNext[0]
  if (nextId) {
    const moved = await moveTo(userId, nextId)
    if (moved.battle) {
      await chooseLineup(userId, cardIds)
      await assert.rejects(() => saveSnapshot(userId, 2), /战斗进行中或战败状态/)

      // 模拟胜利写入了掉落与扣血，然后胜后重打本战，验证回滚
      const beforeDrops = [{ node: moved.battle.nodeId, reward: { coins: 999, expPool: 111 } }]
      await db
        .update(expeditions)
        .set({ nodeDone: true, hpRatio: 0.4, drops: beforeDrops })
        .where(eq(expeditions.id, moved.id))
      await db
        .update(expeditionBattles)
        .set({ status: "won", stars: 1 })
        .where(eq(expeditionBattles.expeditionId, moved.id))

      // 胜利状态下允许存槽位 2
      const saved2 = await saveSnapshot(userId, 2)
      assert.equal(saved2.snapshots?.length, 2)

      // 胜后重打本战：掉落清空、血量回滚、nodeDone=false、retries=1
      const rematched = await retryBattle(userId)
      assert.equal(rematched.nodeDone, false)
      assert.equal(rematched.hpRatio, 1)
      assert.deepEqual(rematched.pending, {})
      assert.equal(rematched.battle?.status, "preparing")
      assert.equal(rematched.battle?.retries, 1)

      // 读槽位 1 回到起点
      const loaded1 = await loadSnapshot(userId, 1)
      assert.equal(loaded1.position, view0.position)
      assert.equal(loaded1.battle, null)
    }
  }
  assert.ok(map)
})

await dropTestDb()
console.log(`${passed} expedition snapshot/rematch tests passed`)
