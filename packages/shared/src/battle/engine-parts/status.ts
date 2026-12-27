import type { SkillDef } from "../../skills"
import type { BattleCard, BattleState, StatusEffect, StatusId } from "../types"
import { CURSE_STAT_CAP_MULT, DOT_STAT_CAP_MULT, ENEMY_STATUS_TEMPLATES, STATUS_CHANCE_BY_TIER } from "../config"
import { FL_STATUS_BONUS } from "../../mod-chips/rules"

import { roll, emit, log } from "./core"
import { hasMod, hasSynergy } from "./mods"
import { statOf } from "./stats"

export function addOrStackStatus(list: StatusEffect[], incoming: StatusEffect, maxStacks = 5) {
  const existing = list.find((item) => item.id === incoming.id)
  if (existing) {
    existing.turns = Math.max(existing.turns, incoming.turns)
    if (incoming.capDamage !== undefined) {
      existing.capDamage = Math.max(existing.capDamage ?? 0, incoming.capDamage)
    }
    if (incoming.id === "bleed" || incoming.id === "armor_break") {
      existing.stacks = Math.min(maxStacks, (existing.stacks ?? 1) + (incoming.stacks ?? 1))
    } else {
      existing.amount = Math.max(existing.amount, incoming.amount)
    }
  } else {
    list.push({ ...incoming, stacks: incoming.stacks ?? 1 })
  }
}

export function applyEnemyStatusById(state: BattleState, statusId: StatusId, turns = 2, capDamage?: number) {
  const template = ENEMY_STATUS_TEMPLATES[statusId]
  if (!template) return
  let actualTurns = turns || template.turns
  if (statusId === "curse") {
    // 诅咒倒计时递增（首次 3 → 4 → 5…），防止无限复读诅咒
    const count = (state.enemy.curseAppliedCount ?? 0) + 1
    state.enemy.curseAppliedCount = count
    actualTurns = (turns || template.turns) + (count - 1)
  }
  addOrStackStatus(state.enemy.statuses, {
    ...template,
    turns: actualTurns,
    ...(capDamage !== undefined ? { capDamage } : {}),
  })
}

/** 技能附带的状态：先过几率（技能自带 × 敌人档位修正），失败写"被抵抗"；返回是否生效 */
export function tryApplySkillStatus(state: BattleState, card: BattleCard, skill: SkillDef): boolean {
  if (!skill.statusId) return false
  const rankBonus = card.trait === "rank_grinder" && state.enemy.tier !== "normal" ? 0.05 : 0
  const chance = Math.min(
    1,
    (skill.statusChance ?? 1) * STATUS_CHANCE_BY_TIER[state.enemy.tier] +
      (hasMod(card, "FL") ? FL_STATUS_BONUS : 0) +
      rankBonus,
  )
  if (roll(state, "player") >= chance) {
    log(state, `${card.name}「${skill.name}」的状态被敌方抵抗！`)
    return false
  }
  // NF+FL：目标身上已有异常时，本次异常多持续 1 回合
  const extraTurns = hasSynergy(card, "nf-fl") && state.enemy.statuses.some((s) => s.isDebuff) ? 1 : 0
  const casterStat = Math.max(statOf(state, card, "atk"), statOf(state, card, "int"))
  const capDamage =
    skill.statusId === "burn" || skill.statusId === "poison" || skill.statusId === "bleed"
      ? Math.max(1, Math.round(casterStat * DOT_STAT_CAP_MULT))
      : skill.statusId === "curse"
        ? Math.max(1, Math.round(casterStat * CURSE_STAT_CAP_MULT))
        : undefined
  applyEnemyStatusById(state, skill.statusId, (skill.turns ?? 2) + extraTurns, capDamage)
  const name = state.enemy.statuses.find((s) => s.id === skill.statusId)?.name ?? skill.statusId
  log(state, `敌方陷入【${name}】`)
  return true
}

export function checkEnemyWakeUp(state: BattleState) {
  if (state.enemy.hardControl) {
    const prev = state.enemy.hardControl === "sleep" ? "眠咒" : "击晕"
    state.enemy.hardControl = null
    emit(state, { type: "wake_up", enemyName: state.enemy.name })
    log(state, `⚠️ ${state.enemy.name} 受到攻击被【打醒】，解除了${prev}状态！`)
  }
}
