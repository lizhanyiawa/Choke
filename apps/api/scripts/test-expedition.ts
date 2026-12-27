// pnpm test:expedition —— 远征点数：发点表、价格、分配校验、主动换人解锁回合、AP 上限传进引擎。
import { resolveEncounter } from "@choke/shared/battle/content"
import { createBattle } from "@choke/shared/battle/engine"
import { canSwapCardReason } from "@choke/shared/battle/engine-parts/legal"
import {
  BASE_AP_MAX,
  BASE_SLOTS,
  DEFAULT_SWAP_UNLOCK_TURN,
  FREE_ALLOCATION,
  FULL_ALLOCATION_COST,
  MAX_SLOTS,
  UPGRADED_AP_MAX,
  allocationCost,
  allocationError,
  apMaxOf,
  cardAllowed,
  firstDisallowedCard,
  swapUnlockTurnOf,
  totalPoints,
  type ExpeditionAllocation,
} from "@choke/shared/expedition-points"
import { PLAYER_MAX_LEVEL } from "@choke/shared/player"
import type { Rarity } from "@choke/shared/types"

import { BATTLE_CONTENT } from "../src/content"
import { face, inputs } from "./lib/battle-bot"

const failures: string[] = []
let count = 0
function check(name: string, ok: boolean, detail = "") {
  count += 1
  if (!ok) failures.push(`${name}${detail ? `：${detail}` : ""}`)
  console.log(`${ok ? "✔" : "✘"} ${name}${!ok && detail ? ` → ${detail}` : ""}`)
}

const alloc = (patch: Partial<ExpeditionAllocation> = {}): ExpeditionAllocation => ({ ...FREE_ALLOCATION, ...patch })

// ---------- 1. 发点表 ----------
check("发点：1 级 8 点", totalPoints(1) === 8, `${totalPoints(1)}`)
check("发点：2 级还是 8 点（没到下一档）", totalPoints(2) === 8)
check("发点：3 级 11 点", totalPoints(3) === 11, `${totalPoints(3)}`)
check("发点：50 级累计 41 点", totalPoints(50) === 41, `${totalPoints(50)}`)
check("发点：50 级以后不再增加", totalPoints(PLAYER_MAX_LEVEL) === totalPoints(50))
check("发点：随等级单调不降", Array.from({ length: PLAYER_MAX_LEVEL }, (_, i) => totalPoints(i + 1)).every((v, i, a) => i === 0 || v >= a[i - 1]!))

// ---------- 2. 价格 ----------
check("价格：免费分配 0 点", allocationCost(FREE_ALLOCATION) === 0)
check("价格：卡槽 5 个 3 点", allocationCost(alloc({ slots: 5 })) === 3)
check("价格：卡槽 7 个 9 点", allocationCost(alloc({ slots: 7 })) === 9)
check("价格：AP 升级 8 点", allocationCost(alloc({ apUpgrade: true })) === 8)
check("价格：默认第 8 回合换人 0 点", allocationCost(alloc({ swapUnlockTurn: 8 })) === 0)
check("价格：第 5 回合换人 6 点", allocationCost(alloc({ swapUnlockTurn: 5 })) === 6)
check("价格：全回合换人 12 点", allocationCost(alloc({ swapUnlockTurn: 1 })) === 12)
check("价格：全点 29 点（卡槽 9 + AP 8 + 全回合换人 12）", FULL_ALLOCATION_COST === 29, `${FULL_ALLOCATION_COST}`)
check("目标：50 级点数够全点", totalPoints(50) >= FULL_ALLOCATION_COST)
check("目标：1 级点不满", totalPoints(1) < FULL_ALLOCATION_COST)

// ---------- 3. 分配校验 ----------
check("校验：免费分配永远合法（1 级也行）", allocationError(FREE_ALLOCATION, 1) === null)
check("校验：1 级 8 点能买 AP 升级", allocationError(alloc({ apUpgrade: true }), 1) === null)
check("校验：1 级买 AP 升级 + 1 个卡槽超点数", allocationError(alloc({ apUpgrade: true, slots: 5 }), 1) !== null)
check("校验：50 级全点合法", allocationError({ slots: MAX_SLOTS, apUpgrade: true, swapUnlockTurn: 1 }, 50) === null)
check("校验：30 级（29 点）全点合法", allocationError({ slots: MAX_SLOTS, apUpgrade: true, swapUnlockTurn: 1 }, 30) === null)
check("校验：全点在 15 级（20 点）买不起", allocationError({ slots: MAX_SLOTS, apUpgrade: true, swapUnlockTurn: 1 }, 15) !== null)
check("校验：卡槽少于基础值被拒", allocationError(alloc({ slots: BASE_SLOTS - 1 }), 50) !== null)
check("校验：卡槽超过上限被拒", allocationError(alloc({ slots: MAX_SLOTS + 1 }), 50) !== null)
check("校验：卡槽不是整数被拒", allocationError(alloc({ slots: 4.5 }), 50) !== null)
check("校验：换人回合非法被拒", allocationError({ ...FREE_ALLOCATION, swapUnlockTurn: 3 }, 50) !== null)
check("校验：apUpgrade 不是布尔被拒", allocationError({ ...FREE_ALLOCATION, apUpgrade: 1 }, 50) !== null)
check("校验：缺字段被拒", allocationError({ slots: 4 }, 50) !== null)
check("校验：旧 maxRarity 快照向后兼容", allocationError({ slots: 4, apUpgrade: false, maxRarity: "E" }, 1) === null)
check("校验：null 和字符串被拒", allocationError(null, 50) !== null && allocationError("x", 50) !== null)

// ---------- 4. 所有稀有度均可出征 ----------
const rarities: Rarity[] = ["C", "UC", "R", "E", "L", "Mythic", "Prismatic"]
check("权限：所有稀有度一律允许", rarities.every((rarity) => cardAllowed(FREE_ALLOCATION, { rarity })))
check("权限：全部合法返回 -1", firstDisallowedCard(FREE_ALLOCATION, [{ rarity: "R" }, { rarity: "Prismatic" }]) === -1)

// ---------- 5. 换人回合与 AP 上限进引擎 ----------
check("换人：默认 8 回合，回退兼容", DEFAULT_SWAP_UNLOCK_TURN === 8 && swapUnlockTurnOf({}) === 8)
check("AP：基础 6，升级后 10", BASE_AP_MAX === 6 && UPGRADED_AP_MAX === 10)
check("AP：apMaxOf 跟分配走", apMaxOf(FREE_ALLOCATION) === 6 && apMaxOf(alloc({ apUpgrade: true })) === 10)
{
  const spec = resolveEncounter(BATTLE_CONTENT, "tutorial-ghost")!
  const cards = inputs([face("a", "tank", "R", 20, 0, ["bulwark_quake"])], 10)
  const bench = inputs([face("b", "tank", "R", 20, 0, ["bulwark_quake"])], 11)
  for (const apMax of [6, 10]) {
    check(`引擎：开战参数 apMax=${apMax} 原样生效`, createBattle(spec, cards, { seed: "ap", apMax }).apMax === apMax)
  }
  const lockedState = createBattle(spec, cards, { seed: "swap8", apMax: 6, bench, swapUnlockTurn: 8 })
  check("引擎：第 8 回合解锁时 Round 1 不能换人", canSwapCardReason(lockedState, 0, bench[0]!.uid) !== null)
  const freeState = createBattle(spec, cards, { seed: "swap1", apMax: 6, bench, swapUnlockTurn: 1 })
  check("引擎：全回合解锁时 Round 1 可直接换人", canSwapCardReason(freeState, 0, bench[0]!.uid) === null)
  const high = inputs([face("m", "tank", "Mythic", 20, 0, ["bulwark_quake"])], 20)
  check("引擎：带 Mythic 也不会自动升 AP 上限", createBattle(spec, high, { seed: "ap", apMax: 6 }).apMax === 6)
}

console.log(`\n${count} 项检查，未通过 ${failures.length}`)
if (failures.length > 0) {
  console.log(failures.map((f) => `  - ${f}`).join("\n"))
  process.exit(1)
}
