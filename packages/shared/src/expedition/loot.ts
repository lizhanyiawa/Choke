import { MOD_SYSTEM_ENABLED } from "../feature-flags"
import { deriveStream, nextRandom, pickWeightedBy } from "../rng"
import type { Reward, RewardTable } from "./content"
import { scaleReward } from "./difficulty"

/**
 * 掉落计算：纯函数，只吃种子。同一个远征种子、同一个名字，永远掷出同样的结果，
 * 所以服务端可以重算，玩家也没法靠重开刷掉落。
 */

export function isRewardEmpty(reward: Reward | undefined | null): boolean {
  if (!reward) return true
  return !(
    reward.coins ||
    reward.essence ||
    reward.playerExp ||
    reward.cardExp ||
    reward.expPool ||
    reward.items?.length ||
    reward.packs?.length ||
    reward.cards?.length ||
    (MOD_SYSTEM_ENABLED && reward.modChips?.length)
  )
}

/** 把若干份奖励加在一起；同样的物品、卡包、卡合并数量 */
export function mergeRewards(...parts: (Reward | undefined | null)[]): Reward {
  const total: Reward = {}
  const items = new Map<string, number>()
  const packs = new Map<string, number>()
  const cards = new Map<string, { cardId: string; foil?: boolean; count: number }>()
  const chips = new Map<number, number>()
  for (const part of parts) {
    if (!part) continue
    for (const key of ["coins", "essence", "playerExp", "cardExp", "expPool"] as const) {
      if (part[key]) total[key] = (total[key] ?? 0) + part[key]!
    }
    for (const { itemId, count } of part.items ?? []) items.set(itemId, (items.get(itemId) ?? 0) + count)
    for (const { pool, count } of part.packs ?? []) packs.set(pool, (packs.get(pool) ?? 0) + count)
    for (const { stars, count } of MOD_SYSTEM_ENABLED ? (part.modChips ?? []) : []) {
      chips.set(stars, (chips.get(stars) ?? 0) + count)
    }
    for (const { cardId, count, foil } of part.cards ?? []) {
      const key = `${cardId}|${foil ? 1 : 0}`
      const hit = cards.get(key)
      if (hit) hit.count += count
      else cards.set(key, { cardId, count, ...(foil ? { foil: true } : {}) })
    }
  }
  if (items.size > 0) total.items = [...items].map(([itemId, count]) => ({ itemId, count })) as Reward["items"]
  if (packs.size > 0) total.packs = [...packs].map(([pool, count]) => ({ pool, count }))
  if (cards.size > 0) total.cards = [...cards.values()]
  if (chips.size > 0) total.modChips = [...chips].map(([stars, count]) => ({ stars, count })) as Reward["modChips"]
  return total
}

/** 仅保留经验部分（允许重复通关拿经验，避免卡死练度）；卡包/金币/道具等全部剥离 */
export function keepExpOnly(reward: Reward | undefined | null): Reward | undefined {
  if (!reward) return undefined
  const out: Reward = {}
  if (reward.playerExp) out.playerExp = reward.playerExp
  if (reward.cardExp) out.cardExp = reward.cardExp
  if (reward.expPool) out.expPool = reward.expPool
  return Object.keys(out).length > 0 ? out : undefined
}

/**
 * 主线重复通关/高威胁度补差额：
 * - 经验（playerExp / cardExp / expPool）每次都按当前 lootMult 全额给；
 * - 非经验部分（金币 / 精华 / 物品 / 卡包）仅当 lootMult > prevLootMult 时补发差额，避免重复刷或低威胁首通亏奖励；
 * - 整卡和芯片不随倍率放大，重复时不再发放。
 */
export function diffRepeatReward(
  raw: Reward | undefined,
  lootMult: number,
  prevLootMult: number,
): Reward | undefined {
  if (!raw) return undefined
  const scaledNew = scaleReward(raw, lootMult)
  if (lootMult <= prevLootMult) return keepExpOnly(scaledNew)
  const scaledPrev = scaleReward(raw, prevLootMult)
  const out: Reward = {}
  for (const key of ["playerExp", "cardExp", "expPool"] as const) {
    if (scaledNew[key]) out[key] = scaledNew[key]
  }
  for (const key of ["coins", "essence"] as const) {
    const diff = (scaledNew[key] ?? 0) - (scaledPrev[key] ?? 0)
    if (diff > 0) out[key] = diff
  }
  if (scaledNew.items?.length) {
    const prevMap = new Map(scaledPrev.items?.map((i) => [i.itemId, i.count]) ?? [])
    const items = scaledNew.items
      .map((i) => ({ itemId: i.itemId, count: i.count - (prevMap.get(i.itemId) ?? 0) }))
      .filter((i) => i.count > 0)
    if (items.length > 0) out.items = items as Reward["items"]
  }
  if (scaledNew.packs?.length) {
    const prevMap = new Map(scaledPrev.packs?.map((p) => [p.pool, p.count]) ?? [])
    const packs = scaledNew.packs
      .map((p) => ({ pool: p.pool, count: p.count - (prevMap.get(p.pool) ?? 0) }))
      .filter((p) => p.count > 0)
    if (packs.length > 0) out.packs = packs
  }
  return Object.keys(out).length > 0 ? out : undefined
}

export interface RollOptions {
  /** 远征种子 */
  seed: string
  /** 随机流名字，如 `loot-n2`、`treasure-n4`；同名同种子掷出同样的结果 */
  stream: string
  /** 这次拿到的星数（战斗节点）；宝箱和没有星级的写 0 */
  stars?: number
  /** 是否首通；只有地图级掉落表才会传 true */
  firstClear?: boolean
  /** 档位掉落倍率：只放大固定和随机部分（主产），星级加成和首通奖励不放大 */
  lootMult?: number
  /** 历史上已经领过的最高倍率（主线防刷 & 高威胁度补差额用；0 表示尚未领过） */
  prevLootMult?: number
  /** 已领过一次性奖励的星级位掩码（bit 0/1/2 对应 1/2/3 星）；命中的星档仅保留经验 */
  claimedStarMask?: number
  /** 主线非首次通关：fixed 与 random 仅保留经验，或当 lootMult > prevLootMult 时补全差额 */
  repeatMainRun?: boolean
}

/**
 * 发放顺序：固定 → 随机 → 星级加成（累加：3 星同时拿 1、2、3 档）→ 首通奖励。
 * 倍率只乘前两项，所以刷高档位能多拿主产，但一次性的星级和首通奖励不会被刷。
 */
export function rollRewardTable(table: RewardTable, options: RollOptions): Reward {
  let stream = deriveStream(options.seed, options.stream)
  const lootMult = options.lootMult ?? 1
  const prevMult =
    options.prevLootMult && options.prevLootMult > 0
      ? options.prevLootMult
      : options.repeatMainRun
        ? 1
        : 0
  const resolveMain = (raw: Reward | undefined) => {
    if (!raw) return undefined
    return prevMult > 0 ? diffRepeatReward(raw, lootMult, prevMult) : scaleReward(raw, lootMult)
  }
  const parts: (Reward | undefined)[] = [resolveMain(table.fixed)]

  if (table.random) {
    for (let i = 0; i < table.random.rolls; i += 1) {
      const [next, roll] = nextRandom(stream)
      stream = next
      const picked = pickWeightedBy(table.random.entries, roll, (entry) => entry.weight).reward
      parts.push(resolveMain(picked))
    }
  }

  const stars = options.stars ?? 0
  const mask = options.claimedStarMask ?? 0
  for (const tier of ["1", "2", "3"] as const) {
    if (stars >= Number(tier)) {
      const bonus = table.starBonus?.[tier]
      const bit = 1 << (Number(tier) - 1)
      parts.push((mask & bit) !== 0 ? keepExpOnly(bonus) : bonus)
    }
  }
  if (options.firstClear) parts.push(table.firstClear)
  return mergeRewards(...parts)
}

/** 整张图的星级档位：拿到的星数占满星的比例，三等分 */
export function mapStarTier(stars: number, maxStars: number): 0 | 1 | 2 | 3 {
  if (maxStars <= 0) return 0
  return Math.min(3, Math.floor((stars / maxStars) * 3)) as 0 | 1 | 2 | 3
}
