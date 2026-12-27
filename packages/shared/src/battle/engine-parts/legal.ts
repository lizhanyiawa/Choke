import type { SkillDef } from "../../skills"
import { SWAP_UNLOCK_TURN } from "../config"
import type { BattleCard, BattleState } from "../types"

import { hasTankAlive } from "./core"

/**
 * 计算技能在当前回合的实际 AP 费用（§6.5 常态 / 疲惫（所有主动技能通用）/ 远征累积 / 单次）
 */
export function effectiveApCost(state: BattleState, card: BattleCard, skill: SkillDef): number {
  let cost = skill.ap
  if (!skill.passive && card.lastTurnSkills.includes(skill.id) && card.trait !== "fl_memorizer") {
    cost += 1
  }
  if (!skill.passive && state.teamStatuses.some((s) => s.id === "freeze")) {
    cost += 1
  }
  if (!skill.passive && card.statuses.some((s) => s.id === "paralyze")) {
    cost += 1
  }
  if (skill.costTag === "accumulate") {
    cost += card.accumulatedUses[skill.id] ?? 0
  }
  return Math.min(state.apMax, cost)
}

/**
 * 檢查技能当前是否可用；返回不可用原因或 null
 */
export function canUseSkillReason(state: BattleState, cardIndex: number, skillId: string): string | null {
  if (state.phase !== "player") return "战斗已结束"
  const card = state.cards[cardIndex]
  if (!card) return "无效卡槽"
  if (card.down) return "该卡处于 DOWN 状态"
  if (card.acted) return "该卡本回合已行动"
  if (card.statuses.some((s) => s.id === "stun")) return "该卡处于眩晕状态，本回合无法行动"
  if (card.statuses.some((s) => s.id === "petrify")) return "该卡处于【石化】状态，无法行动（需异常净化解除）"

  const skill = card.skills.find((item) => item.id === skillId)
  if (!skill || skill.passive) return "被动技能自动生效"
  if ((skill.once || skill.costTag === "once") && card.usedOnce.includes(skill.id)) {
    return "单次技能本场已使用"
  }
  if (skill.unlockTurn && state.turn < skill.unlockTurn) {
    return `【${skill.name}】前 ${skill.unlockTurn - 1} 回合锁定（第 ${skill.unlockTurn} 回合解锁，当前 Round ${state.turn}）`
  }
  if (skill.comboExactZero && state.combo !== 0) {
    return `【${skill.name}】仅限 Combo 为 0 时施放（当前 Combo ${state.combo}）`
  }
  if (skill.maxTeamHpRatio !== undefined && state.teamHp / Math.max(1, state.teamHpMax) > skill.maxTeamHpRatio) {
    return `【${skill.name}】仅限队伍生命 ≤ ${Math.round(skill.maxTeamHpRatio * 100)}% 时施放`
  }
  if (
    card.statuses.some((s) => s.id === "silence") &&
    (card.job === "mage" || card.job === "support")
  ) {
    return "处于【沉默】状态，无法使用法术/辅助主动技"
  }

  const apCost = effectiveApCost(state, card, skill)
  if (state.ap < apCost) return `还差 ${apCost - state.ap} AP`
  if (skill.kind === "interrupt" && state.interruptUsedThisTurn) {
    return "每回合最多尝试 1 次打断"
  }
  return null
}

/** 主动换人是否已在本回合解锁（兼容 freeSwap 与自定义 swapUnlockTurn） */
export function effectiveSwapUnlockTurn(state: Pick<BattleState, "freeSwap" | "swapUnlockTurn">): number {
  return state.freeSwap ? 1 : (state.swapUnlockTurn ?? SWAP_UNLOCK_TURN)
}

/**
 * 检查战中替补换人是否合法（前 N-1 回合锁定含 DOWN 卡，第 N 回合起解锁；已退场卡不可再上场）
 */
export function canSwapCardReason(
  state: BattleState,
  activeSlotIndex: number,
  benchUid: number,
): string | null {
  if (state.phase !== "player") return "战斗已结束"
  const unlockTurn = effectiveSwapUnlockTurn(state)
  if (state.turn < unlockTurn) {
    return `前 ${unlockTurn - 1} 回合无法主动换人（第 ${unlockTurn} 回合解锁，当前 Round ${state.turn}）`
  }
  const outCard = state.cards[activeSlotIndex]
  const inCard = state.bench.find((b) => b.uid === benchUid)
  if (!outCard || !inCard) return "找不到对应替补卡牌"
  if (inCard.swappedOut) return "该卡本场已退场，无法再次上场"
  if (inCard.down) return "该替补卡已处于 DOWN 状态"
  if (outCard.acted && !outCard.down) return "该卡本回合已行动，无法换人"
  return null
}

/**
 * 我方回合里还有没有任何能做的操作（出技能 / 升防御 / 换人）；
 * 全都做不了时界面可以提示或自动结束回合。不改状态。
 */
export function hasLegalAction(state: BattleState): boolean {
  if (state.phase !== "player") return false
  for (let i = 0; i < state.cards.length; i += 1) {
    for (const skill of state.cards[i]!.skills) {
      if (canUseSkillReason(state, i, skill.id) === null) return true
    }
  }
  const maxTier = hasTankAlive(state.cards) ? 4 : 2
  if (state.ap >= 1 && state.defenseTier + 1 <= maxTier) return true
  if (state.turn >= effectiveSwapUnlockTurn(state)) {
    const benchReady = state.bench.some((b) => !b.down && !b.swappedOut)
    if (benchReady && state.cards.some((c) => c.down || !c.acted)) return true
  }
  return false
}
