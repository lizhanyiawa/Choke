import { and, eq, gte, inArray, sql } from "drizzle-orm"
import type { FastifyInstance } from "fastify"
import { z } from "zod"

import { CONTENT, type ItemId, type ItemStack, type ShopItemId } from "@choke/shared/content"
import { nextReset, periodKey } from "@choke/shared/reset"

import { requireSelf } from "../auth/guard"
import { db } from "../db/client"
import { shopPurchases, userPacks, users } from "../db/schema"
import { grantItems, loadItems, mergeStacks, spendItems } from "../items"
import { recordLedger, type LedgerEntryInput } from "../ledger"
import { PACK_POOLS, type PackPoolId } from "../packs/inventory"
import { TxAbort, lockUser, runTx, type Tx } from "../tx"

const paramsSchema = z.object({ userId: z.string() })
const buyBodySchema = z.object({
  itemId: z.string().min(1),
  count: z.number().int().min(1).max(10).default(1),
})

async function getShopUsed(
  executor: Tx | typeof db,
  userId: string,
  itemId: ShopItemId,
  pKey: string,
): Promise<number> {
  const [row] = await executor
    .select({ count: shopPurchases.count })
    .from(shopPurchases)
    .where(
      and(
        eq(shopPurchases.userId, userId),
        eq(shopPurchases.itemId, itemId),
        eq(shopPurchases.periodKey, pKey),
      ),
    )
    .limit(1)
  return row?.count ?? 0
}

function pickGambleEntry<T extends { weight: number }>(pool: readonly T[]): T {
  const total = pool.reduce((sum, entry) => sum + entry.weight, 0)
  let roll = Math.random() * total
  for (const entry of pool) {
    if (roll < entry.weight) return entry
    roll -= entry.weight
  }
  return pool[pool.length - 1]!
}

export async function shopRoutes(app: FastifyInstance) {
  /** 统一商店列表：返回分区商品、当前周期已购/剩余限购与下次重置时间 */
  app.get("/users/:userId/shop", async (request, reply) => {
    const { userId: paramUserId } = paramsSchema.parse(request.params)
    const userId = requireSelf(request, reply, paramUserId)
    if (!userId) return

    const now = Date.now()
    const ids = Object.keys(CONTENT.shop) as ShopItemId[]
    // 一次取回各商品当前周期的购买数，免得每个商品各查一次占满连接池
    const purchases = await db
      .select({ itemId: shopPurchases.itemId, periodKey: shopPurchases.periodKey, count: shopPurchases.count })
      .from(shopPurchases)
      .where(
        and(
          eq(shopPurchases.userId, userId),
          inArray(shopPurchases.periodKey, [...new Set(ids.map((id) => periodKey(CONTENT.shop[id].period, now)))]),
        ),
      )
    const usedByKey = new Map(purchases.map((row) => [`${row.itemId}|${row.periodKey}`, row.count]))
    const entries = ids.map((id) => {
      const def = CONTENT.shop[id]
      const used = usedByKey.get(`${id}|${periodKey(def.period, now)}`) ?? 0
      return {
        id,
        name: def.name,
        summary: def.summary,
        section: def.section,
        period: def.period,
        limit: def.limit,
        used,
        remaining: Math.max(0, def.limit - used),
        nextResetAt: nextReset(def.period, now),
        cost: def.cost,
        reward: def.reward,
      }
    })

    return { ok: true, data: { items: entries } }
  })

  /** 统一商店购买：限购校验 + 扣金币/碎片 + 发放固定或博弈绑定产出 */
  app.post("/users/:userId/shop/buy", async (request, reply) => {
    const { userId: paramUserId } = paramsSchema.parse(request.params)
    const userId = requireSelf(request, reply, paramUserId)
    if (!userId) return

    const body = buyBodySchema.parse(request.body)
    if (!Object.hasOwn(CONTENT.shop, body.itemId)) {
      return reply.code(400).send({
        ok: false,
        error: { code: "unknown_shop_item", message: `未知商店商品：${body.itemId}` },
      })
    }

    const itemId = body.itemId as ShopItemId
    const def = CONTENT.shop[itemId]
    const qty = body.count
    const now = Date.now()
    const pKey = periodKey(def.period, now)

    const result = await runTx(reply, async (tx) => {
      await lockUser(tx, userId)

      const used = await getShopUsed(tx, userId, itemId, pKey)
      if (used + qty > def.limit) {
        throw new TxAbort(
          400,
          "shop_limit_reached",
          `${def.name}本周期限购剩余不足（剩余 ${Math.max(0, def.limit - used)} / ${def.limit}）`,
          { used, limit: def.limit, remaining: Math.max(0, def.limit - used) },
        )
      }

      const [userRow] = await tx
        .select({ coins: users.coins, essence: users.essence, expPool: users.expPool })
        .from(users)
        .where(eq(users.id, userId))
        .limit(1)
      if (!userRow) throw new TxAbort(404, "not_found", "用户不存在")

      const coinCost = (def.cost.coins ?? 0) * qty
      const essenceCost = (def.cost.essence ?? 0) * qty
      let coins = userRow.coins
      let essence = userRow.essence
      let expPool = userRow.expPool

      if (coinCost > 0) {
        const [wallet] = await tx
          .update(users)
          .set({ coins: sql`${users.coins} - ${coinCost}` })
          .where(and(eq(users.id, userId), gte(users.coins, coinCost)))
          .returning({ coins: users.coins })
        if (!wallet) {
          throw new TxAbort(400, "not_enough_coins", `金币不足：${userRow.coins} / ${coinCost}`, {
            need: coinCost,
            coins: userRow.coins,
          })
        }
        coins = wallet.coins
      }

      if (essenceCost > 0) {
        const [wallet] = await tx
          .update(users)
          .set({ essence: sql`${users.essence} - ${essenceCost}` })
          .where(and(eq(users.id, userId), gte(users.essence, essenceCost)))
          .returning({ essence: users.essence })
        if (!wallet) {
          throw new TxAbort(400, "not_enough_essence", `闪卡精华不足：${userRow.essence} / ${essenceCost}`, {
            need: essenceCost,
            essence: userRow.essence,
          })
        }
        essence = wallet.essence
      }

      const costItems: ItemStack[] = (def.cost.items ?? []).map((s) => ({
        itemId: s.itemId as ItemId,
        count: s.count * qty,
      }))
      if (costItems.length > 0) {
        await spendItems(tx, userId, costItems)
      }

      const grantedItemsRaw: ItemStack[] = []
      const packTotals = new Map<PackPoolId, number>()
      let grantedExpPool = 0
      let grantedEssence = 0

      const collectPayload = (
        payload: {
          items?: readonly { itemId: string; count: number }[]
          packs?: readonly { pool: string; count: number }[]
          expPool?: number
          essence?: number
        },
        mult: number,
      ) => {
        for (const stack of payload.items ?? []) {
          grantedItemsRaw.push({ itemId: stack.itemId as ItemId, count: stack.count * mult })
        }
        for (const pack of payload.packs ?? []) {
          if (!(PACK_POOLS as readonly string[]).includes(pack.pool)) {
            throw new TxAbort(400, "unknown_pack", `商店商品里有不存在的卡包：${pack.pool}`)
          }
          const pool = pack.pool as PackPoolId
          packTotals.set(pool, (packTotals.get(pool) ?? 0) + pack.count * mult)
        }
        if (payload.expPool) grantedExpPool += payload.expPool * mult
        if (payload.essence) grantedEssence += payload.essence * mult
      }

      if (def.reward.kind === "fixed") {
        collectPayload(def.reward, qty)
      } else {
        for (let i = 0; i < qty; i += 1) {
          collectPayload(pickGambleEntry(def.reward.pool), 1)
        }
      }

      const grantedItems = mergeStacks(grantedItemsRaw)
      if (grantedItems.length > 0) {
        await grantItems(tx, userId, grantedItems)
      }

      const grantedPacks = [...packTotals].map(([pool, count]) => ({ pool, count }))
      for (const { pool, count } of grantedPacks) {
        await tx
          .insert(userPacks)
          .values({ userId, pool, count })
          .onConflictDoUpdate({
            target: [userPacks.userId, userPacks.pool],
            set: { count: sql`${userPacks.count} + ${count}` },
          })
      }

      if (grantedExpPool > 0 || grantedEssence > 0) {
        const [updated] = await tx
          .update(users)
          .set({
            ...(grantedExpPool > 0 ? { expPool: sql`${users.expPool} + ${grantedExpPool}` } : {}),
            ...(grantedEssence > 0 ? { essence: sql`${users.essence} + ${grantedEssence}` } : {}),
          })
          .where(eq(users.id, userId))
          .returning({ coins: users.coins, essence: users.essence, expPool: users.expPool })
        if (updated) {
          coins = updated.coins
          essence = updated.essence
          expPool = updated.expPool
        }
      }

      await tx
        .insert(shopPurchases)
        .values({ userId, itemId, periodKey: pKey, count: qty })
        .onConflictDoUpdate({
          target: [shopPurchases.userId, shopPurchases.itemId, shopPurchases.periodKey],
          set: { count: sql`${shopPurchases.count} + ${qty}`, updatedAt: new Date() },
        })

      const ledger: LedgerEntryInput[] = []
      if (coinCost > 0) ledger.push({ kind: "coins", delta: -coinCost })
      if (essenceCost > 0) ledger.push({ kind: "essence", delta: -essenceCost })
      for (const s of costItems) ledger.push({ kind: "item", ref: s.itemId, delta: -s.count })
      for (const s of grantedItems) ledger.push({ kind: "item", ref: s.itemId, delta: s.count })
      for (const p of grantedPacks) ledger.push({ kind: "pack", ref: p.pool, delta: p.count })
      if (grantedExpPool > 0) ledger.push({ kind: "expPool", delta: grantedExpPool })
      if (grantedEssence > 0) ledger.push({ kind: "essence", delta: grantedEssence })
      await recordLedger(tx, userId, ledger, { source: "shop", sourceRef: `${itemId}:${pKey}` })

      return {
        itemId,
        count: qty,
        used: used + qty,
        remaining: Math.max(0, def.limit - (used + qty)),
        coins,
        essence,
        expPool,
        items: await loadItems(userId, tx),
        granted: {
          items: grantedItems,
          packs: grantedPacks,
          expPool: grantedExpPool,
          essence: grantedEssence,
        },
      }
    })
    if (!result) return

    return { ok: true, data: result }
  })
}
