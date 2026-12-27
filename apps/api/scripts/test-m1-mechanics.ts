// M1 战斗机制底盘测试：8 回合换人 + 退场锁定 + 睡眠不误打醒/破醒双倍 + DOT 面板上限 + 诅咒递增 + 石化/麻痹
import assert from "node:assert/strict"

import { resolveEncounter } from "@choke/shared/battle/content"
import { SWAP_UNLOCK_TURN } from "@choke/shared/battle/config"
import {
  canSwapCardReason,
  canUseSkillReason,
  createBattle,
  effectiveApCost,
  endTurn,
  playSkill,
  swapBattleCard,
} from "@choke/shared/battle/engine"
import { applyEnemyStatusById, tryApplySkillStatus } from "@choke/shared/battle/engine-parts/status"
import { runPlayerTurnStartSequence } from "@choke/shared/battle/engine-parts/turn"
import { SKILLS } from "@choke/shared/skills"

import { BATTLE_CONTENT } from "../src/content"
import { buildRoster, ROSTER_PRESETS } from "./lib/battle-bot"

const encounter = resolveEncounter(BATTLE_CONTENT, "conductor-p1")!
const roster = buildRoster(ROSTER_PRESETS.ch4_7x7!)

// 1. 8 回合换人解锁（前 7 回合含 DOWN 卡锁定）+ 退场锁定 + freeSwap 豁免
{
  const state = createBattle(encounter, roster.field, { seed: "m1-swap", apMax: 10, bench: roster.bench })
  state.cards[0]!.down = true
  const r1 = canSwapCardReason(state, 0, state.bench[0]!.uid)
  assert.ok(r1 && r1.includes(`第 ${SWAP_UNLOCK_TURN} 回合`), `第 1 回合 DOWN 也不应能换人，实际：${r1}`)

  state.turn = SWAP_UNLOCK_TURN
  const outUid = state.cards[0]!.uid
  const inUid = state.bench[0]!.uid
  assert.equal(canSwapCardReason(state, 0, inUid), null, "第 8 回合应解锁换人")
  assert.equal(swapBattleCard(state, 0, inUid), null, "第 8 回合换人应成功")
  const swappedOutCard = state.bench.find((c) => c.uid === outUid)!
  assert.equal(swappedOutCard.swappedOut, true, "主动换下场的卡应标记 swappedOut")
  assert.ok(
    canSwapCardReason(state, 0, outUid)?.includes("退场"),
    "已退场卡不应允许再次换回场上",
  )

  const freeState = createBattle(encounter, roster.field, { seed: "m1-freeswap", apMax: 10, bench: roster.bench })
  freeState.freeSwap = true
  assert.equal(canSwapCardReason(freeState, 0, freeState.bench[0]!.uid), null, "freeSwap 应允许第 1 回合换人")
}

// 2. 睡眠：回合初自动支援 & 迅捷抢攻不打醒；手动攻击破醒享 ×2 增伤；DOT 不打醒
{
  const state = createBattle(encounter, roster.field, { seed: "m1-sleep", apMax: 10, bench: roster.bench })
  state.enemy.hardControl = "sleep"
  state.playerSupports.push({
    id: "test-auto-atk",
    name: "测试炮台",
    kind: "attack",
    element: "physical",
    job: "warrior",
    atk: 5000,
    power: 1,
    procRate: 1,
    turns: 3,
    triggered: false,
    roleText: "测试自动攻击支援",
  })
  const hpBefore = state.enemy.hp
  runPlayerTurnStartSequence(state)
  assert.equal(state.enemy.hardControl, "sleep", "回合初支援与抢攻不应打醒睡眠目标")
  assert.equal(state.enemy.hp, hpBefore, "睡眠目标在回合初不应受到自动攻击伤害")

  // 挂一个燃烧测试 DOT 结算不打醒睡眠
  applyEnemyStatusById(state, "burn", 3, 5000)
  endTurn(state)
  // 敌方被睡眠跳过行动后，DOT 结算不应打醒（若 hardControl 仍在或被正常回合消耗，检查至少未触发 wake_up 事件）
  assert.equal(
    state.events.some((e) => e.type === "wake_up"),
    false,
    "DOT 结算不应触发打醒事件",
  )

  // 对比睡眠破醒首段伤害 vs 非睡眠伤害（清空敌方开局屏障以便纯净对比直伤）
  const baseState = createBattle(encounter, roster.field, { seed: "m1-wake-cmp", apMax: 10, bench: roster.bench })
  const sleepState = createBattle(encounter, roster.field, { seed: "m1-wake-cmp", apMax: 10, bench: roster.bench })
  baseState.enemySupports = []
  sleepState.enemySupports = []
  sleepState.enemy.hardControl = "sleep"
  const atkIdx = baseState.cards.findIndex((c) => c.skills.some((s) => !s.passive && s.kind === "damage" && s.ap <= baseState.ap))
  assert.ok(atkIdx >= 0, "应存在可释放的伤害技能")
  const atkSkill = baseState.cards[atkIdx]!.skills.find((s) => !s.passive && s.kind === "damage" && s.ap <= baseState.ap)!
  const bBefore = baseState.enemy.hp
  const sBefore = sleepState.enemy.hp
  playSkill(baseState, atkIdx, atkSkill.id)
  playSkill(sleepState, atkIdx, atkSkill.id)
  const bDmg = bBefore - baseState.enemy.hp
  const sDmg = sBefore - sleepState.enemy.hp
  assert.ok(sDmg > bDmg * 1.5, `睡眠破醒伤害应显著高于常态（破醒 ${sDmg} vs 常态 ${bDmg}）`)
  assert.equal(sleepState.enemy.hardControl, null, "主动攻击后应解除睡眠")
}

// 3. 诅咒倒计时递增（3 → 4 → 5）+ DOT 施法者面板上限约束
{
  const state = createBattle(encounter, roster.field, { seed: "m1-dot", apMax: 10, bench: roster.bench })
  applyEnemyStatusById(state, "curse", 3)
  assert.equal(state.enemy.statuses.find((s) => s.id === "curse")?.turns, 3, "首次诅咒 3 回合")
  state.enemy.statuses = []
  applyEnemyStatusById(state, "curse", 3)
  assert.equal(state.enemy.statuses.find((s) => s.id === "curse")?.turns, 4, "第二次诅咒递增至 4 回合")
  state.enemy.statuses = []
  applyEnemyStatusById(state, "curse", 3)
  assert.equal(state.enemy.statuses.find((s) => s.id === "curse")?.turns, 5, "第三次诅咒递增至 5 回合")

  // DOT 面板上限：极低面板卡挂毒/烧，伤害应被 capDamage 截断
  const poisonSkill = Object.values(SKILLS).find((s) => s.statusId === "poison" || s.statusId === "burn")
  if (poisonSkill) {
    const lowCard = state.cards[0]!
    lowCard.stats.atk = 100
    lowCard.stats.int = 100
    state.enemy.hpMax = 10_000_000
    state.enemy.hp = 10_000_000
    state.bench = []
    tryApplySkillStatus(state, lowCard, { ...poisonSkill, statusChance: 1 })
    const st = state.enemy.statuses.find((s) => s.id === poisonSkill.statusId)
    assert.ok(st && st.capDamage !== undefined && st.capDamage <= 2000, `DOT 应受施法者面板上限约束，实际 capDamage=${st?.capDamage}`)
  }
}

// 4. 石化锁死行动 + 麻痹主动技 AP +1
{
  const state = createBattle(encounter, roster.field, { seed: "m1-ctrl", apMax: 10, bench: roster.bench })
  const card = state.cards[0]!
  const activeSkill = card.skills.find((s) => !s.passive)!
  const normalCost = effectiveApCost(state, card, activeSkill)
  card.statuses.push({ id: "paralyze", name: "麻痹", amount: 1, turns: 2, isDebuff: true })
  assert.equal(
    effectiveApCost(state, card, activeSkill),
    Math.min(state.apMax, normalCost + 1),
    "麻痹应令主动技能 AP +1",
  )
  card.statuses.push({ id: "petrify", name: "石化", amount: 1, turns: 2, isDebuff: true })
  assert.ok(canUseSkillReason(state, 0, activeSkill.id)?.includes("石化"), "石化应禁止卡牌行动")
}

console.log("M1 战斗机制底盘测试全部通过")
