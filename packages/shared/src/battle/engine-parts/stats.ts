import type { BattleCard, BattleState, SideSupportUnit, StatusEffect } from "../types"
import {
  DEFENSE_REDUCTION_TANK,
  LOW_HP_THRESHOLD,
  ARMOR_RESIST_PER_TIER,
  BENCH_WEIGHT,
  FIELD_WEIGHT,
  SHELL_MIN_DAMAGE,
  TEAM_DAMAGE_REDUCE_CAP,
  TOTAL_DEFENSE_REDUCTION_CAP,
} from "../config"
import { defenseReductionOf, mitigation } from "../rules"

import { hasTankAlive, passivesOf, teamEffectSum } from "./core"

function supportStatBonus(supports: SideSupportUnit[], stat: "atk" | "int" | "def"): number {
  return supports
    .filter((s) => s.kind === "aura" && !s.bannedTurns && (s.stat === stat || (s.stat === "atk" && stat === "int")))
    .reduce((max, s) => Math.max(max, s.amount ?? 0), 0)
}

function statusBonus(statuses: StatusEffect[], stat: "atk" | "int" | "def"): number {
  let posMax = 0
  let negSum = 0
  for (const status of statuses) {
    if (status.stat !== stat) continue
    if (status.amount > 0) posMax = Math.max(posMax, status.amount)
    else if (status.amount < 0) negSum += status.amount
  }
  return posMax + negSum
}

/** 算我方属性要用到的那部分战斗状态；出征准备页没有完整的 BattleState，只拼这几项 */
export type StatContext = Pick<BattleState, "cards" | "bench" | "teamHp" | "teamHpMax" | "teamStatuses" | "playerSupports">

/** 替补份额：替补卡该项数据之和 × BENCH_WEIGHT，平分给活着的上阵卡（单卡最多吃到正常份额的 2 倍） */
function benchShare(state: StatContext, stat: "atk" | "int" | "def"): number {
  if (state.bench.length === 0) return 0
  const alive = state.cards.filter((c) => !c.down).length
  const total = state.bench.reduce(
    (sum, c) => sum + c.stats[stat] * (c.trait === "group_chatter" ? 1.12 : 1),
    0,
  )
  const divisor = Math.max(1, alive, state.cards.length / 2)
  return (total * BENCH_WEIGHT) / divisor
}

export function statOf(state: StatContext, card: BattleCard, stat: "atk" | "int" | "def"): number {
  let value = card.stats[stat] * FIELD_WEIGHT + benchShare(state, stat)
  const lowHp = state.teamHp / Math.max(1, state.teamHpMax) < LOW_HP_THRESHOLD
  if (stat !== "def" && lowHp) {
    for (const skill of passivesOf(card)) if (skill.lowHpMul) value *= skill.lowHpMul
  }
  if (stat === "def") {
    for (const skill of passivesOf(card)) if (skill.defMul) value *= skill.defMul
  }
  const cardMod = statusBonus(card.statuses, stat)
  const teamMod = statusBonus(state.teamStatuses, stat)
  const supMod = supportStatBonus(state.playerSupports, stat)
  const chatterBonus = Math.min(
    0.03,
    state.cards.filter((c) => !c.down && c.trait === "group_chatter").length * 0.015,
  )
  const weakenMod =
    stat !== "def" && (card.statuses.some((s) => s.id === "weaken") || state.teamStatuses.some((s) => s.id === "weaken"))
      ? -0.2
      : 0
  return Math.max(1, Math.round(value * Math.max(0.2, 1 + cardMod + teamMod + supMod + chatterBonus + weakenMod)))
}

function armorBreakStacks(state: StatContext): number {
  return state.teamStatuses.find((s) => s.id === "armor_break")?.stacks ?? 0
}

/** 手动防御档位（右翼防御按钮 / guard 技能）：绝对伤害减免，扣除破防层数 */
export function manualDefenseTier(state: BattleState): number {
  return Math.max(0, state.defenseTier - armorBreakStacks(state))
}

/** 重装甲支援档位（如 warden_armor）：给全队 DEF / 魔法抗性加成，扣除破防层数 */
export function armorSupportTier(state: StatContext): number {
  const tier = state.playerSupports
    .filter((s) => s.kind === "armor" && !s.bannedTurns)
    .reduce((max, s) => Math.max(max, s.defenseTier ?? 0), 0)
  return Math.max(0, tier - armorBreakStacks(state))
}

/** 我方某张卡承受伤害时用的抗性（物理看 DEF，魔法看 INT），含重装甲加成 */
export function playerResist(state: StatContext, card: BattleCard, magic: boolean): number {
  const base = statOf(state, card, magic ? "int" : "def")
  return Math.round(base * (1 + ARMOR_RESIST_PER_TIER * armorSupportTier(state)))
}

/**
 * 承受伤害系数：重装甲（走 DEF/(DEF+K)）和手动防御（最终伤害减免）两个乘区叠加，
 * 总减伤不超过 TOTAL_DEFENSE_REDUCTION_CAP
 */
export function incomingDamageFactor(
  state: BattleState,
  resist: number,
  attackerAtk = 0,
  ignoreManual = false,
  target?: BattleCard,
): number {
  const manual = ignoreManual ? 0 : defenseReductionOf(manualDefenseTier(state), hasTankAlive(state.cards))
  const team = Math.min(TEAM_DAMAGE_REDUCE_CAP, teamEffectSum(state.cards, "teamDamageReduce"))
  const veteranTeam = state.turn <= 2 && state.cards.some((c) => !c.down && c.trait === "veteran_steady") ? 0.03 : 0
  const selfTraitReduce =
    (target?.trait === "veteran_steady" ? 0.03 : 0) +
    (target?.trait === "nf_survivor" && state.teamHp / Math.max(1, state.teamHpMax) < 0.4 ? 0.08 : 0) +
    (target?.trait === "so_spinner" ? 0.04 : 0)
  return Math.max(
    1 - TOTAL_DEFENSE_REDUCTION_CAP,
    (1 - mitigation(resist, attackerAtk)) *
      (1 - manual) *
      (1 - team) *
      (1 - veteranTeam) *
      (1 - selfTraitReduce) *
      (1 - (state.modRuntime?.ezCarry ?? 0)),
  )
}

/** 计算敌方当前生效的防御档位（来自左侧敌方装甲/防御支援，扣除我方施加的破防层数） */
export function effectiveEnemyDefenseTier(state: BattleState): number {
  const enemyArmor = state.enemySupports
    .filter((s) => (s.kind === "armor" || s.kind === "defense") && !s.bannedTurns)
    .reduce((max, s) => Math.max(max, s.defenseTier ?? 0), 0)
  const breakStacks = state.enemy.statuses.find((s) => s.id === "armor_break")?.stacks ?? 0
  return Math.max(0, enemyArmor - breakStacks)
}

/** 敌方光环支援（aura）对指定属性的百分比增益（同属性取最高） */
export function enemySupportStatBonus(state: BattleState, stat: "atk" | "int" | "def"): number {
  return state.enemySupports
    .filter((s) => s.kind === "aura" && !s.bannedTurns && (s.stat === stat || (s.stat === "atk" && stat === "int")))
    .reduce((max, s) => Math.max(max, s.amount ?? s.pct ?? 0), 0)
}

/** 敌方屏障结界（ward）对物理或法术直接伤害的减免乘数 */
export function enemyWardFactor(state: BattleState, magic: boolean): number {
  const targetKind = magic ? "magic" : "physical"
  let factor = 1
  for (const s of state.enemySupports) {
    if (s.kind === "ward" && !s.bannedTurns && s.wardKind === targetKind) {
      factor *= 1 - (s.pct ?? 0.5)
    }
  }
  return Math.max(0, factor)
}

/** 我方军师独立乘区（同系只取最高值不叠加，1.0 = 无加成） */
export function playerStrategistMult(state: BattleState): number {
  let maxBonus = 0
  for (const s of state.playerSupports) {
    if (s.kind === "strategist" && !s.bannedTurns) {
      maxBonus = Math.max(maxBonus, s.amount ?? 0)
    }
  }
  return 1 + maxBonus
}

/** 我方毒强化倍率（取最高值，1.0 = 默认，2.0 = 毒伤翻倍） */
export function playerPoisonBoostMult(state: BattleState): number {
  let maxBoost = 0
  for (const s of state.playerSupports) {
    if (s.kind === "poison_boost" && !s.bannedTurns) {
      maxBoost = Math.max(maxBoost, s.amount ?? 1)
    }
  }
  return 1 + maxBoost
}

/** 我方叠层成长型支援的伤害加成汇总 */
export function playerStackingBonus(state: BattleState): number {
  let bonus = 0
  for (const s of state.playerSupports) {
    if (s.kind === "stacking" && !s.bannedTurns) {
      bonus += (s.amount ?? 0.08) * (s.stacks ?? 1)
    }
  }
  return bonus
}

/** 敌方压制支援（suppression）对玩家的各项惩罚汇总 */
export function suppressionEffects(state: BattleState): {
  apPenalty: number
  healPenalty: number
  supportProcPenalty: number
} {
  let apPenalty = 0
  let healPenalty = 0
  let supportProcPenalty = 0
  for (const s of state.enemySupports) {
    if (s.kind !== "suppression" || s.bannedTurns) continue
    apPenalty = Math.max(apPenalty, s.apPenalty ?? 0)
    healPenalty = Math.max(healPenalty, s.healPenalty ?? 0)
    supportProcPenalty = Math.max(supportProcPenalty, s.supportProcPenalty ?? 0)
  }
  return {
    apPenalty: Math.min(1, apPenalty),
    healPenalty: Math.min(0.9, healPenalty),
    supportProcPenalty: Math.min(0.9, supportProcPenalty),
  }
}

/** 硬壳支援的伤害门槛：单段伤害低于它只算 SHELL_MIN_DAMAGE（500）；硬壳不能被拆除，也不受禁援影响 */
function shellThreshold(state: BattleState): number {
  return state.enemySupports.reduce((max, s) => (s.kind === "shell" ? Math.max(max, s.threshold ?? 0) : max), 0)
}

/** 我方每一段直接伤害（技能、侧面支援攻击、迅捷抢攻）最后都过这一道；持续伤害和反伤不过 */
export function applyShell(state: BattleState, damage: number): number {
  return damage < shellThreshold(state) ? Math.min(damage, SHELL_MIN_DAMAGE) : damage
}

export function enemyDefence(state: BattleState, magic: boolean): number {
  const base = magic ? state.enemy.int : state.enemy.def
  const bonus = statusBonus(state.enemy.statuses, magic ? "int" : "def")
  const auraBonus = enemySupportStatBonus(state, magic ? "int" : "def")
  const enragePenalty = !magic && state.enemy.statuses.some((s) => s.id === "enrage") ? -0.3 : 0
  // 敌方防御档位已经为 0 时，破防层数改为削减 DEF（-20%/-40%/-70%/-90%）
  const enemyArmor = state.enemySupports.some((s) => (s.kind === "armor" || s.kind === "defense") && !s.bannedTurns)
  const breakStacks = state.enemy.statuses.find((s) => s.id === "armor_break")?.stacks ?? 0
  const defBreakPenalty =
    !enemyArmor && breakStacks > 0
      ? -(DEFENSE_REDUCTION_TANK[Math.min(breakStacks, DEFENSE_REDUCTION_TANK.length - 1)] ?? 0)
      : 0
  return Math.max(1, Math.round(base * Math.max(0.1, 1 + bonus + auraBonus + enragePenalty + defBreakPenalty)))
}
