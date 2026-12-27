// M3 侧面支援生态测试：3档专精拆解、纯非攻击驱散破完全物免/魔免、我方次数免伤盾、军师独立乘区、毒强化、组装延迟、叠层、多格垫子
import assert from "node:assert/strict"

import { resolveEncounter } from "@choke/shared/battle/content"
import { createBattle, endTurn, playSkill } from "@choke/shared/battle/engine"
import { applyEnemyStatusById } from "@choke/shared/battle/engine-parts/status"
import { runPlayerTurnStartSequence } from "@choke/shared/battle/engine-parts/turn"
import type { SkillDef } from "@choke/shared/skills"

import { BATTLE_CONTENT } from "../src/content"
import { buildRoster, ROSTER_PRESETS } from "./lib/battle-bot"

const encounter = resolveEncounter(BATTLE_CONTENT, "conductor-p1")!
const roster = buildRoster(ROSTER_PRESETS.ch4_7x7!)

function makeSkill(patch: Partial<SkillDef>): SkillDef {
  return {
    id: patch.id ?? "m3_test",
    name: patch.name ?? "M3测试",
    job: patch.job ?? "support",
    element: patch.element ?? "light",
    ap: patch.ap ?? 1,
    kind: patch.kind ?? "damage",
    ...patch,
  }
}

// 1. 3 档拆解 + 完全物免 + 纯非攻击驱散
{
  const state = createBattle(encounter, roster.field, { seed: "m3-dispel", apMax: 10, bench: roster.bench })
  state.enemySupports = [
    {
      id: "e-t3",
      name: "不可拆核心",
      kind: "aura",
      element: "dark",
      tier: 3,
      permanent: true,
      roleText: "不可拆",
    },
    {
      id: "e-t2-ward",
      name: "完全物理免疫",
      kind: "ward",
      wardKind: "physical",
      pct: 1,
      element: "earth",
      tier: 2,
      lockTag: "armor_break",
      permanent: true,
      roleText: "物理免疫",
    },
  ]

  // 带伤害的破甲拆支援技打在物理免疫上：hitCount === 0，附带拆支援失效
  const dmgBreak = makeSkill({
    id: "m3_dmg_break",
    job: "warrior",
    element: "physical",
    power: 1.0,
    clearEnemySupports: 1,
    breakTier: 2,
    breakTags: ["armor_break"],
  })
  state.cards[0]!.skills.push(dmgBreak)
  const hpBefore = state.enemy.hp
  playSkill(state, 0, dmgBreak.id)
  assert.equal(state.enemy.hp, hpBefore, "完全物理免疫应使物理伤害归零")
  assert.equal(state.enemySupports.length, 2, "伤害被完全免疫时，附带拆支援应失效")

  // 纯非攻击驱散：如果缺少 armor_break 词条，拆不动 tier=2 带锁支援
  const wrongDispel = makeSkill({
    id: "m3_wrong_dispel",
    kind: "debuff",
    clearEnemySupports: 1,
    breakTier: 2,
    breakTags: ["magic_break"],
  })
  const rightDispel = makeSkill({
    id: "m3_right_dispel",
    kind: "debuff",
    clearEnemySupports: 1,
    breakTier: 2,
    breakTags: ["armor_break"],
  })
  state.cards[1]!.skills.push(wrongDispel, rightDispel)
  state.ap = 10
  assert.equal(playSkill(state, 1, wrongDispel.id), null)
  assert.equal(state.enemySupports.length, 2, "词条不匹配时纯驱散也拆不动带锁支援")
  state.cards[1]!.acted = false
  state.ap = 10
  assert.equal(playSkill(state, 1, rightDispel.id), null)
  assert.equal(state.enemySupports.some((s) => s.id === "e-t2-ward"), false, "匹配词条的纯驱散应无视物免拆掉强度 2 支援")
  assert.equal(state.enemySupports.some((s) => s.id === "e-t3"), true, "强度 3 支援不可拆")
}

// 2. 我方次数绝对免伤盾（barrier）+ 垫子多格占位（spawnCount）
{
  const state = createBattle(encounter, roster.field, { seed: "m3-barrier", apMax: 10, bench: roster.bench })
  state.enemySupports = []
  state.playerSupports = []
  const barrierSkill = makeSkill({
    id: "m3_barrier",
    kind: "summon",
    supportDef: {
      kind: "barrier",
      name: "绝对屏障",
      element: "light",
      stacks: 2,
      tier: 2,
      turns: 3,
      roleText: "抵消 2 次敌方攻击",
    },
  })
  const swarmSpawn = makeSkill({
    id: "m3_swarm",
    kind: "summon",
    supportDef: {
      kind: "attack",
      name: "音符使魔",
      element: "wind" as never,
      power: 0.2,
      spawnCount: 3,
      tier: 1,
      turns: 3,
      roleText: "占位垫子",
    },
  })
  state.cards[0]!.skills.push(barrierSkill)
  state.cards[1]!.skills.push(swarmSpawn)
  playSkill(state, 0, barrierSkill.id)
  playSkill(state, 1, swarmSpawn.id)
  assert.equal(state.playerSupports.length, 4, "1 个屏障 + 3 个占位垫子应占 4 格")

  // 敌方攻击 1 次（1 hit）应被屏障抵消 1 层，血量不变
  state.enemy.intents = [
    { id: "test-atk", kind: "attack", label: "重击", element: "physical", power: 2.0, hits: 1, desc: "测试" },
  ]
  const teamBefore = state.teamHp
  endTurn(state)
  assert.equal(state.teamHp, teamBefore, "我方次数盾应抵消敌方本次攻击伤害")
  assert.equal(state.playerSupports.find((s) => s.kind === "barrier")?.stacks, 1, "次数盾应消耗 1 层剩 1 层")
}

// 3. 独立乘区军师（strategist）+ 叠层成长（stacking）+ 组装延迟（assemble）+ 毒强化（poison_boost）
{
  const base = createBattle(encounter, roster.field, { seed: "m3-strat", apMax: 10, bench: roster.bench })
  const buff = createBattle(encounter, roster.field, { seed: "m3-strat", apMax: 10, bench: roster.bench })
  base.enemySupports = []
  buff.enemySupports = []
  buff.playerSupports = []

  const stratSkill = makeSkill({
    id: "m3_strat",
    kind: "summon",
    supportDef: {
      kind: "strategist",
      name: "军师光环",
      element: "light",
      amount: 0.5,
      tier: 2,
      turns: 3,
      roleText: "独立最终伤害 +50%",
    },
  })
  const stackSkill = makeSkill({
    id: "m3_stack",
    kind: "summon",
    supportDef: {
      kind: "stacking",
      name: "分裂微件",
      element: "thunder",
      amount: 0.1,
      maxStacks: 3,
      stackable: true,
      tier: 1,
      turns: 3,
      roleText: "叠层增伤",
    },
  })
  const dmg = makeSkill({ id: "m3_dmg", job: "warrior", element: "physical", power: 1.0 })
  base.cards[0]!.stats.crit = 0
  buff.cards[0]!.stats.crit = 0
  base.cards[0]!.skills.push(dmg)
  buff.cards[0]!.skills.push(dmg)
  buff.cards[1]!.skills.push(stratSkill)
  buff.cards[2]!.skills.push(stackSkill)

  buff.ap = 10
  buff.cards[1]!.trigger = null
  buff.cards[2]!.trigger = null
  assert.equal(playSkill(buff, 1, stratSkill.id), null)
  assert.equal(playSkill(buff, 2, stackSkill.id), null)
  buff.cards[2]!.acted = false
  buff.cards[2]!.trigger = null
  assert.equal(playSkill(buff, 2, stackSkill.id), null)
  assert.equal(buff.playerSupports.filter((s) => s.kind === "stacking").length, 1, "可叠层支援重复部署不占新格")
  assert.equal(buff.playerSupports.find((s) => s.kind === "stacking")?.stacks, 2, "叠层应升至 2 层")

  const bBefore = base.enemy.hp
  const uBefore = buff.enemy.hp
  base.ap = 10
  buff.ap = 10
  assert.equal(playSkill(base, 0, dmg.id), null)
  assert.equal(playSkill(buff, 0, dmg.id), null)
  assert.ok(uBefore - buff.enemy.hp > (bBefore - base.enemy.hp) * 1.7, "军师(×1.5) × 叠层(×1.2) 应提供显著独立增伤")

  // 组装延迟型支援：0/2 → 第 1 回合初变 1/2，第 2 回合初变 2/2 激活回 1 AP
  buff.playerSupports = [
    {
      id: "sup-asm",
      name: "蓄能炮台",
      kind: "assemble",
      element: "fire",
      assembleProgress: 0,
      assembleNeed: 2,
      tier: 1,
      turns: 5,
      roleText: "组装中 (0/2)",
    },
  ]
  buff.ap = 3
  runPlayerTurnStartSequence(buff)
  assert.equal(buff.ap, 3, "组装 1/2 未完成时不回 AP")
  runPlayerTurnStartSequence(buff)
  assert.equal(buff.ap, 4, "组装 2/2 完成后应激活回复 1 AP")

  // 毒强化（poison_boost）：存在时中毒引爆伤害翻倍
  const p1 = createBattle(encounter, roster.field, { seed: "m3-p", apMax: 10, bench: roster.bench })
  const p2 = createBattle(encounter, roster.field, { seed: "m3-p", apMax: 10, bench: roster.bench })
  p1.enemySupports = []
  p2.enemySupports = []
  p1.enemy.hpMax = 200_000
  p1.enemy.hp = 200_000
  p2.enemy.hpMax = 200_000
  p2.enemy.hp = 200_000
  applyEnemyStatusById(p1, "poison", 2)
  applyEnemyStatusById(p2, "poison", 2)
  p2.playerSupports.push({
    id: "sup-pb",
    name: "毒理催化",
    kind: "poison_boost",
    element: "wood",
    amount: 1.0,
    tier: 2,
    turns: 3,
    roleText: "毒伤翻倍",
  })
  const det = makeSkill({ id: "m3_det", detonateDot: true, power: 0.01 })
  p1.cards[0]!.skills.push(det)
  p2.cards[0]!.skills.push(det)
  const d1 = p1.enemy.hp
  const d2 = p2.enemy.hp
  playSkill(p1, 0, det.id)
  playSkill(p2, 0, det.id)
  assert.ok(d2 - p2.enemy.hp > (d1 - p1.enemy.hp) * 1.8, "毒强化应使中毒伤害翻倍")
}

console.log("M3 侧面支援生态测试全部通过")
