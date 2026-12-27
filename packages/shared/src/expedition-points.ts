import { CONTENT } from "./content"
import type { Rarity } from "./types"

/**
 * 远征点数：出征前把点数花在卡槽、AP 上限和主动换人解锁回合上，结果写进出征快照，途中不能改。
 * 数值在 content/progression.json 的 expedition 段；这里只放规则。
 */
const RULES = CONTENT.progression.expedition

/** 主动换人解锁回合档位（第一档免费，后续逐档降低解锁回合） */
export const SWAP_TIERS = RULES.swapTiers
export const DEFAULT_SWAP_UNLOCK_TURN = SWAP_TIERS[0]!.turn

export const BASE_SLOTS = RULES.baseSlots
export const MAX_SLOTS = RULES.baseSlots + RULES.slotCosts.length
export const BASE_AP_MAX = RULES.ap.base
export const UPGRADED_AP_MAX = RULES.ap.upgraded

export interface ExpeditionAllocation {
  /** 上场卡槽数，BASE_SLOTS 到 MAX_SLOTS */
  slots: number
  /** 是否把 AP 上限升到 UPGRADED_AP_MAX */
  apUpgrade: boolean
  /** 主动换人解锁回合（8 = 默认第 8 回合，5 = 第 5 回合，1 = 全回合随时换人） */
  swapUnlockTurn: number
}

/** 不花任何点数的分配：本机练习和教学战用 */
export const FREE_ALLOCATION: Readonly<ExpeditionAllocation> = {
  slots: BASE_SLOTS,
  apUpgrade: false,
  swapUnlockTurn: DEFAULT_SWAP_UNLOCK_TURN,
}

/** 到这个玩家等级为止累计拿到的点数 */
export function totalPoints(level: number): number {
  return RULES.pointsByLevel.reduce((sum, [from, points]) => (level >= from ? sum + points : sum), 0)
}

export function swapUnlockTurnOf(allocation: Partial<ExpeditionAllocation>): number {
  return typeof allocation.swapUnlockTurn === "number" && SWAP_TIERS.some((t) => t.turn === allocation.swapUnlockTurn)
    ? allocation.swapUnlockTurn
    : DEFAULT_SWAP_UNLOCK_TURN
}

function swapTierCost(turn: number): number {
  return SWAP_TIERS.find((t) => t.turn === turn)?.cost ?? 0
}

function slotsCost(slots: number): number {
  return RULES.slotCosts.slice(0, Math.max(0, slots - RULES.baseSlots)).reduce((sum, cost) => sum + cost, 0)
}

/** 这份分配一共要花多少点 */
export function allocationCost(allocation: Partial<ExpeditionAllocation> & Pick<ExpeditionAllocation, "slots" | "apUpgrade">): number {
  return slotsCost(allocation.slots) + (allocation.apUpgrade ? RULES.ap.cost : 0) + swapTierCost(swapUnlockTurnOf(allocation))
}

/** 卡槽、AP、主动换人全部点满要花的点数 */
export const FULL_ALLOCATION_COST = allocationCost({
  slots: MAX_SLOTS,
  apUpgrade: true,
  swapUnlockTurn: SWAP_TIERS[SWAP_TIERS.length - 1]!.turn,
})

export function apMaxOf(allocation: Pick<ExpeditionAllocation, "apUpgrade">): number {
  return allocation.apUpgrade ? RULES.ap.upgraded : RULES.ap.base
}

/** 稀有度不再受远征点数限制，所有卡牌均可带入出征 */
export function cardAllowed(allocation: Partial<ExpeditionAllocation>, card: { rarity: Rarity; isHero?: boolean }): boolean {
  void allocation
  void card
  return true
}

/** 校验服务端收到的分配（来路不明的输入）；合法返回 null，否则返回原因 */
export function allocationError(input: unknown, level: number): string | null {
  if (typeof input !== "object" || input === null) return "分配格式不对"
  const raw = input as Partial<ExpeditionAllocation> & { maxRarity?: unknown }
  const { slots, apUpgrade } = raw
  if (!Number.isInteger(slots) || slots! < BASE_SLOTS || slots! > MAX_SLOTS) {
    return `卡槽数必须是 ${BASE_SLOTS} 到 ${MAX_SLOTS}`
  }
  if (typeof apUpgrade !== "boolean") return "AP 升级必须是 true 或 false"
  const swapTurn =
    raw.swapUnlockTurn === undefined && typeof raw.maxRarity === "string"
      ? DEFAULT_SWAP_UNLOCK_TURN
      : raw.swapUnlockTurn
  if (typeof swapTurn !== "number" || !SWAP_TIERS.some((t) => t.turn === swapTurn)) {
    return "主动换人解锁回合不合法"
  }
  const cost = allocationCost({ slots: slots!, apUpgrade, swapUnlockTurn: swapTurn })
  const have = totalPoints(level)
  if (cost > have) return `点数不够：需要 ${cost}，当前 ${have}`
  return null
}

/** 保留导出签名以兼容旧调用；所有稀有度均可出征，恒返回 -1 */
export function firstDisallowedCard(
  allocation: Partial<ExpeditionAllocation>,
  cards: readonly { rarity: Rarity; isHero?: boolean }[],
): number {
  void allocation
  void cards
  return -1
}
