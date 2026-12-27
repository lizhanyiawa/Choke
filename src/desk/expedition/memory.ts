import {
  BASE_SLOTS,
  DEFAULT_SWAP_UNLOCK_TURN,
  MAX_SLOTS,
  SWAP_TIERS,
  allocationCost,
  swapUnlockTurnOf,
  type ExpeditionAllocation,
} from "@choke/shared/expedition-points"
import type { ExpeditionView } from "@choke/shared/expedition/view"

import { makeCardSlots, type CardSlots } from "./cardSlots"

/**
 * 玩家自己配的东西记在本机：
 * - 布阵：只记当前这一局（账号 + 远征 id），开新一局就把旧的删掉。下一场 / 战败重打默认摆上一场的阵容。
 * - 准备页：每个账号一份「上次出征带的卡 + 点数分配」，下次打开准备页先摆上。
 * 只影响默认摆什么，丢了不影响进度，所以存不下就算了。
 */

const LINEUP_PREFIX = "choke:xp-lineup:"
const PREP_PREFIX = "choke:xp-prep:"

const lineupKey = (userId: string, runId: number) => `${LINEUP_PREFIX}${userId}:${runId}`

function readJson(key: string): unknown {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as unknown) : null
  } catch {
    return null
  }
}

function writeJson(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // 隐私模式 / 配额满：这次就不记了
  }
}

const isIdList = (value: unknown): value is number[] =>
  Array.isArray(value) && value.every((id) => Number.isInteger(id))

/** 上一场的阵容；读的时候顺手删掉这个账号别的局留下的 */
export function loadLineup(userId: string, runId: number): number[] {
  const own = lineupKey(userId, runId)
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const key = localStorage.key(i)
      if (key?.startsWith(`${LINEUP_PREFIX}${userId}:`) && key !== own) localStorage.removeItem(key)
    }
  } catch {
    // 读不了 localStorage：当没记过
  }
  const saved = readJson(own)
  return isIdList(saved) ? saved : []
}

export function saveLineup(userId: string, runId: number, lineup: readonly number[]) {
  writeJson(lineupKey(userId, runId), lineup)
}

/** 摆上上一场还在卡池的卡，失效的那一格留空，不挪动其余卡。 */
export function initialLineup(userId: string, view: ExpeditionView): CardSlots {
  const inPool = new Set(view.pool.map((entry) => entry.userCardId))
  const slots = makeCardSlots(view.allocation.slots, loadLineup(userId, view.id))
  return slots.map((id) => id !== null && inPool.has(id) ? id : null)
}

/** 进战默认上场阵容：优先沿用本局保存的阵容，否则直接取准备页排在前面的首发槽位 */
export function defaultBattleLineup(userId: string, view: ExpeditionView): number[] {
  const inPool = new Set(view.pool.map((entry) => entry.userCardId))
  const saved = loadLineup(userId, view.id).filter((id) => inPool.has(id))
  const slots = view.allocation.slots
  if (saved.length === slots) return saved
  const rest = view.pool.map((entry) => entry.userCardId).filter((id) => !saved.includes(id))
  return [...saved, ...rest].slice(0, slots)
}

export interface PrepMemory {
  cardIds: number[]
  allocation: ExpeditionAllocation
}

export function loadPrep(userId: string): PrepMemory | null {
  const saved = readJson(`${PREP_PREFIX}${userId}`) as Partial<PrepMemory> | null
  if (!saved || !isIdList(saved.cardIds) || typeof saved.allocation !== "object" || saved.allocation === null) return null
  return { cardIds: saved.cardIds, allocation: saved.allocation }
}

export function savePrep(userId: string, memory: PrepMemory) {
  writeJson(`${PREP_PREFIX}${userId}`, memory)
}

/** 这张地图默认的点数分配：基础卡槽、基础 AP、默认第 8 回合解锁主动换人 */
export function defaultAllocation(deckSize: number): ExpeditionAllocation {
  return { slots: Math.min(BASE_SLOTS, deckSize), apUpgrade: false, swapUnlockTurn: DEFAULT_SWAP_UNLOCK_TURN }
}

/**
 * 准备页打开时摆什么：上次的点数分配按这张地图的卡槽范围收一收，点数不够就回默认；
 * 上次带的卡在原槽位恢复；不能带的卡留空，只恢复这张地图容得下的槽位。
 */
export function restorePrep(
  userId: string,
  deckSize: number,
  points: number,
  usable: (id: number, allocation: ExpeditionAllocation) => boolean,
): { cardIds: CardSlots; allocation: ExpeditionAllocation } {
  const saved = loadPrep(userId)
  const fallback = defaultAllocation(deckSize)
  if (!saved) return { cardIds: makeCardSlots(deckSize), allocation: fallback }
  const maxSlots = Math.min(MAX_SLOTS, deckSize)
  const minSlots = Math.min(BASE_SLOTS, maxSlots)
  const { slots, apUpgrade } = saved.allocation
  const swapTurn = swapUnlockTurnOf(saved.allocation)
  const fitted: ExpeditionAllocation = {
    slots: Number.isInteger(slots) ? Math.min(maxSlots, Math.max(minSlots, slots)) : fallback.slots,
    apUpgrade: apUpgrade === true,
    swapUnlockTurn: SWAP_TIERS.some((t) => t.turn === swapTurn) ? swapTurn : DEFAULT_SWAP_UNLOCK_TURN,
  }
  const allocation = allocationCost(fitted) <= points ? fitted : fallback
  const seen = new Set<number>()
  const cardIds = makeCardSlots(deckSize, saved.cardIds).map((id) => {
    if (id === null || seen.has(id) || !usable(id, allocation)) return null
    seen.add(id)
    return id
  })
  return { cardIds, allocation }
}
