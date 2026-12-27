// M2 战斗机制测试：攻击三分/浮空克制、标签特攻、确定性擦伤/<必中>、条件必暴/Combo0/低血限制、状态引爆、非Boss处决、Overkill星级、与M2↔M3强耦合
import assert from "node:assert/strict"

import { resolveEncounter } from "@choke/shared/battle/content"
import { AIR_MELEE_MULT, GRAZE_MULT } from "@choke/shared/battle/config"
import { canUseSkillReason, createBattle, evaluateStars, playSkill } from "@choke/shared/battle/engine"
import { applyEnemyStatusById } from "@choke/shared/battle/engine-parts/status"
import type { SkillDef } from "@choke/shared/skills"

import { BATTLE_CONTENT } from "../src/content"
import { buildRoster, ROSTER_PRESETS } from "./lib/battle-bot"

const encounter = resolveEncounter(BATTLE_CONTENT, "conductor-p1")!
const roster = buildRoster(ROSTER_PRESETS.ch4_7x7!)

function makeTestSkill(patch: Partial<SkillDef>): SkillDef {
  return {
    id: patch.id ?? "test_skill",
    name: patch.name ?? "测试技能",
    job: patch.job ?? "warrior",
    element: patch.element ?? "physical",
    ap: patch.ap ?? 1,
    kind: patch.kind ?? "damage",
    power: patch.power ?? 1.0,
    hits: patch.hits ?? 1,
    ...patch,
  }
}

// 1. 攻击三分（melee / ranged / magic）+ 浮空（air）克制：近战打浮空减半且不破盾，远程正常破盾
{
  const normal = createBattle(encounter, roster.field, { seed: "m2-air", apMax: 10, bench: roster.bench })
  const air = createBattle(encounter, roster.field, { seed: "m2-air", apMax: 10, bench: roster.bench })
  normal.enemySupports = []
  normal.enemy.weaknesses = ["physical"]
  air.enemySupports = []
  air.enemy.traits = ["air"]
  air.enemy.shield = 5
  air.enemy.weaknesses = ["physical"]

  const melee = makeTestSkill({ id: "t_melee", attackType: "melee", element: "physical", power: 1.0 })
  const ranged = makeTestSkill({ id: "t_ranged", attackType: "ranged", element: "physical", power: 1.0 })
  normal.cards[0]!.skills.push(melee)
  air.cards[0]!.skills.push(melee, ranged)

  const nBefore = normal.enemy.hp
  const aBefore = air.enemy.hp
  playSkill(normal, 0, melee.id)
  playSkill(air, 0, melee.id)
  const nDmg = nBefore - normal.enemy.hp
  const aDmg = aBefore - air.enemy.hp
  assert.ok(
    Math.abs(aDmg - Math.round(nDmg * AIR_MELEE_MULT)) <= 2,
    `近战打浮空应约 ×${AIR_MELEE_MULT}（常态 ${nDmg} vs 浮空 ${aDmg}）`,
  )
  assert.equal(air.enemy.shield, 5, "近战打浮空不应削减弱点护盾")

  air.cards[0]!.acted = false
  playSkill(air, 0, ranged.id)
  assert.equal(air.enemy.shield, 4, "远程打浮空应正常削减弱点护盾")
}

// 2. 确定性擦伤（致盲 + melee/ranged → ×0.65 且不加 Combo）vs <必中> / magic 无视擦伤
{
  const base = createBattle(encounter, roster.field, { seed: "m2-blind", apMax: 10, bench: roster.bench })
  const blind = createBattle(encounter, roster.field, { seed: "m2-blind", apMax: 10, bench: roster.bench })
  base.enemySupports = []
  blind.enemySupports = []
  blind.cards[0]!.statuses.push({ id: "blind", name: "致盲", amount: 1, turns: 2, isDebuff: true })

  const melee = makeTestSkill({ id: "t_melee2", attackType: "melee", power: 1.0 })
  const sure = makeTestSkill({ id: "t_sure", attackType: "melee", sureHit: true, power: 1.0 })
  base.cards[0]!.skills.push(melee)
  blind.cards[0]!.skills.push(melee, sure)

  const bBefore = base.enemy.hp
  const gBefore = blind.enemy.hp
  playSkill(base, 0, melee.id)
  playSkill(blind, 0, melee.id)
  const bDmg = bBefore - base.enemy.hp
  const gDmg = gBefore - blind.enemy.hp
  assert.equal(blind.combo, 0, "致盲擦伤不应增加 Combo")
  assert.ok(gDmg <= Math.round(bDmg * GRAZE_MULT) + 5, `致盲擦伤应降伤至约 ×${GRAZE_MULT}`)

  blind.cards[0]!.acted = false
  playSkill(blind, 0, sure.id)
  assert.equal(blind.combo, 1, "<必中> 技能无视致盲应正常增加 Combo")
}

// 3. 条件必暴 + Combo=0 + 低血限制 + 种族特攻
{
  const state = createBattle(encounter, roster.field, { seed: "m2-cond", apMax: 10, bench: roster.bench })
  state.enemySupports = []
  state.enemy.traits = ["swarm"]

  const c0 = makeTestSkill({ id: "t_c0", comboExactZero: true, slayerTrait: "swarm", slayerBonus: 0.5 })
  const lowHpSkill = makeTestSkill({ id: "t_lowhp", maxTeamHpRatio: 0.4 })
  state.cards[0]!.skills.push(c0, lowHpSkill)

  assert.equal(canUseSkillReason(state, 0, c0.id), null, "Combo=0 时应可用")
  assert.ok(canUseSkillReason(state, 0, lowHpSkill.id)?.includes("生命"), "满血时低血技能应不可用")
  state.combo = 1
  assert.ok(canUseSkillReason(state, 0, c0.id)?.includes("Combo"), "Combo>0 时 Combo=0 技能应不可用")

  state.combo = 0
  state.cards[0]!.stats.crit = 0
  const critSkill = makeTestSkill({ id: "t_crit", critWhen: "vulnerable", power: 1.0 })
  state.cards[0]!.skills.push(critSkill)
  applyEnemyStatusById(state, "vulnerable", 2)
  playSkill(state, 0, critSkill.id)
  assert.ok(
    state.events.some((e) => e.type === "damage" && e.target === "enemy" && e.crit === true),
    "满足 critWhen=vulnerable 时应必定暴击",
  )
}

// 4. 状态引爆（Detonate）+ 返还 AP
{
  const state = createBattle(encounter, roster.field, { seed: "m2-detonate", apMax: 10, bench: roster.bench })
  state.enemySupports = []
  state.enemy.hpMax = 200_000
  state.enemy.hp = 200_000
  applyEnemyStatusById(state, "burn", 3)
  applyEnemyStatusById(state, "poison", 2)
  const det = makeTestSkill({ id: "t_det", ap: 2, detonateDot: true, detonateApPerStatus: 1, power: 0.5 })
  state.cards[0]!.skills.push(det)
  const apBefore = state.ap
  playSkill(state, 0, det.id)
  assert.equal(state.enemy.statuses.some((s) => s.id === "burn" || s.id === "poison"), false, "引爆后应清除 DOT")
  assert.equal(state.ap, apBefore - 2 + 2, "引爆 2 种 DOT 应返还 2 AP")
  assert.ok(
    state.events.some((e) => e.type === "damage" && e.source?.includes("引爆") && e.amount > 10_000),
    "引爆应结算剩余 DOT 总伤",
  )
}

// 5. 非 Boss 处决 + Overkill 星级条件 + M2↔M3 伤害被屏障抵消则不拆支援
{
  const state = createBattle(encounter, roster.field, { seed: "m2-exec", apMax: 10, bench: roster.bench })
  state.enemy.tier = "normal"
  state.enemy.hpMax = 100_000
  state.enemy.hp = 25_000
  state.enemySupports = [
    {
      id: "test-barrier",
      name: "绝对屏障",
      kind: "barrier",
      element: "earth",
      stacks: 1,
      tier: 1,
      turns: 2,
      triggered: false,
      roleText: "抵消 1 次攻击",
    },
  ]
  const dmgBreak = makeTestSkill({ id: "t_break", clearEnemySupports: 1, breakTier: 1, power: 0.1 })
  state.cards[0]!.skills.push(dmgBreak)
  playSkill(state, 0, dmgBreak.id)
  assert.equal(state.enemySupports.length, 0, "屏障消耗了本次命中，所以敌方屏障被消耗掉1层（自身消散）")

  // 若敌方另有一格免疫支援 + 1 层屏障，被屏障完全抵消时（hitCount === 0），后面的普通支援不应被附带拆除
  state.enemySupports = [
    {
      id: "test-keep",
      name: "保留支援",
      kind: "armor",
      element: "earth",
      defenseTier: 1,
      tier: 1,
      turns: 2,
      triggered: false,
      roleText: "护甲",
    },
    {
      id: "test-barrier2",
      name: "绝对屏障",
      kind: "barrier",
      element: "earth",
      stacks: 1,
      tier: 1,
      turns: 2,
      triggered: false,
      roleText: "抵消 1 次攻击",
    },
  ]
  state.cards[0]!.acted = false
  playSkill(state, 0, dmgBreak.id)
  assert.equal(state.enemySupports.some((s) => s.id === "test-keep"), true, "hitCount === 0 时附带拆支援效果应失效")

  // 非 Boss 处决
  state.ap = 10
  const exec = makeTestSkill({ id: "t_exec", ap: 1, executeThresholdPct: 0.3, power: 0.01 })
  state.cards[1]!.skills.push(exec)
  assert.equal(playSkill(state, 1, exec.id), null)
  assert.equal(state.phase, "won", "残血非 Boss 应被处决直接击杀")

  // Overkill 星级
  state.starConditions = [{ type: "overkillPct", value: 20 }]
  state.maxOverkillRatio = 0.25
  assert.equal(evaluateStars(state).count, 1, "溢伤 25% 应达成 overkillPct: 20 星级")
}

console.log("M2 战斗机制测试全部通过")
