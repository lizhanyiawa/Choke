// Step 2B-1 敌方支援新机制、AI 条件/节流与单卡控制状态单元测试（纯内存，不碰数据库）
import assert from "node:assert/strict"

import { intentsFor, evalCondition } from "@choke/shared/battle/ai"
import type { EncounterSpec } from "@choke/shared/battle/content"
import { createBattle, endTurn, playSkill, swapBattleCard, effectiveEnemyDefenseTier } from "@choke/shared/battle/engine"
import { canUseSkillReason } from "@choke/shared/battle/engine-parts/legal"
import { applyEnemyStatusById } from "@choke/shared/battle/engine-parts/status"
import { mapGeneratorSchema } from "@choke/shared/expedition/content"
import { SKILLS, cardSkillOf } from "@choke/shared/skills"
import type { CardFaceData } from "@choke/shared/types"

let count = 0
function check(name: string, fn: () => void) {
  fn()
  count += 1
  console.log(`✔ ${name}`)
}

function makeCardFace(id: string, job: CardFaceData["job"], skillIds: string[]): CardFaceData {
  return {
    id,
    name: `测试卡-${id}`,
    rarity: "E",
    job,
    mods: [],
    no: 1,
    total: 100,
    globalRank: 1000,
    pp: 5000,
    level: 40,
    constellation: 0,
    rollBp: 1000,
    skills: skillIds.map((sid) => cardSkillOf(SKILLS[sid]!)),
  }
}

function makeBaseSpec(overrides: Partial<EncounterSpec> = {}): EncounterSpec {
  return {
    id: "test-mech",
    summary: "test",
    background: "test",
    healSoftCap: 0.5,
    recommend: { elements: ["fire"], skills: [] },
    stars: [
      { type: "turnsAtMost", value: 10 },
      { type: "noDown" },
      { type: "apSpentAtMost", value: 30 },
    ],
    enemy: {
      id: "test-enemy",
      name: "测试机制怪",
      title: "TEST",
      tier: "elite",
      element: "earth",
      weaknesses: ["fire"],
      hiddenWeaknesses: [],
      weaknessWindows: [],
      shieldMax: 3,
      traits: [],
      stats: { hp: 100_000, atk: 2000, int: 2000, def: 3000 },
      ai: {
        moves: {
          hit: { kind: "attack", label: "普攻", element: "physical", power: 0.5, hits: 1, desc: "" },
        },
        script: [{ always: "hit" }],
      },
    },
    supports: [],
    ...overrides,
  }
}

const warriorFace = makeCardFace("w1", "warrior", ["war_fire_slash", "breaker_break"])
const mageFace = makeCardFace("m1", "mage", ["mage_zero_ice"])
const supportFace = makeCardFace("s1", "support", ["healer_cleanse"])

check("1. barrier 抵消直伤与附带效果、不挡 DOT、且可被 break_support 拆除", () => {
  const spec = makeBaseSpec({
    supports: [
      { id: "sup-barrier", name: "次数屏障", kind: "barrier", element: "light", stacks: 1, maxStacks: 1, tier: 1, permanent: true, roleText: "抵消 1 次" },
    ],
  })
  const state = createBattle(spec, [{ uid: 1, cardId: "w1", face: warriorFace }], { seed: "b1", apMax: 6 })
  state.ap = 6
  assert.equal(state.enemySupports.length, 1)

  // 第一下打在 barrier 上：伤害为 0、不挂 burn、不削 shield、消耗 barrier
  assert.equal(playSkill(state, 0, "war_fire_slash"), null)
  assert.equal(state.enemy.hp, 100_000)
  assert.equal(state.enemy.shield, 3)
  assert.equal(state.enemy.statuses.length, 0)
  assert.equal(state.enemySupports.length, 0)

  // 挂 DOT（burn）后再加一个 barrier，DOT 照样扣血且不消耗 barrier
  state.enemySupports.push({ id: "sup-barrier-2", name: "二号屏障", kind: "barrier", element: "light", stacks: 1, tier: 1, permanent: true, roleText: "" })
  applyEnemyStatusById(state, "burn", 2)
  assert.equal(endTurn(state), null)
  assert.ok(state.enemy.hp < 100_000, "DOT 应穿透 barrier 扣血")
  assert.equal(state.enemySupports[0]?.stacks, 1, "DOT 不应消耗 barrier")

  // 用 break_support 拆掉 barrier
  assert.equal(playSkill(state, 0, "breaker_break"), null)
  assert.equal(state.enemySupports.length, 0, "barrier 应可被拆支援拆除")
})

check("2. regen 与 heal_block 交互、ward 物法分流减伤、suppression 压制、敌方 aura 与 defense", () => {
  const spec = makeBaseSpec({
    supports: [
      { id: "sup-regen", name: "再生", kind: "regen", element: "wood", healPct: 0.1, tier: 1, permanent: true, roleText: "" },
      { id: "sup-ward", name: "物理结界", kind: "ward", element: "earth", wardKind: "physical", pct: 0.5, tier: 1, permanent: true, roleText: "" },
      { id: "sup-sup", name: "战场压制", kind: "suppression", element: "dark", apPenalty: 1, healPenalty: 0.5, tier: 1, permanent: true, roleText: "" },
      { id: "sup-aura", name: "战吼光环", kind: "aura", element: "fire", stat: "atk", amount: 0.5, tier: 1, permanent: true, roleText: "" },
      { id: "sup-def", name: "敌方防御", kind: "defense", element: "metal", defenseTier: 2, tier: 1, permanent: true, roleText: "" },
    ],
  })
  const state = createBattle(spec, [
    { uid: 1, cardId: "w1", face: warriorFace },
    { uid: 2, cardId: "m1", face: mageFace },
    { uid: 3, cardId: "s1", face: supportFace },
  ], { seed: "b2", apMax: 6 })
  state.ap = 6

  // 敌方 defense 生效档位 = 2，挂 1 层 armor_break 后降为 1
  assert.equal(effectiveEnemyDefenseTier(state), 2)
  applyEnemyStatusById(state, "armor_break", 2)
  assert.equal(effectiveEnemyDefenseTier(state), 1)

  // ward (physical 50% 减免) 只减物理直伤，不减法术直伤
  const dmgBefore = state.enemy.hp
  assert.equal(playSkill(state, 0, "breaker_break"), null) // physical
  const physDmg = dmgBefore - state.enemy.hp
  const dmgBeforeMagic = state.enemy.hp
  assert.equal(playSkill(state, 1, "mage_zero_ice"), null) // ice (magic)
  const magicDmg = dmgBeforeMagic - state.enemy.hp
  assert.ok(magicDmg > physDmg * 1.4, "物理结界应显著压低物理直伤而不减法术")

  // suppression healPenalty 50%：我方治疗量减半
  state.teamHp = Math.round(state.teamHpMax * 0.5)
  const hpBeforeHeal = state.teamHp
  assert.equal(playSkill(state, 2, "healer_cleanse"), null)
  const healed = state.teamHp - hpBeforeHeal
  assert.ok(healed > 0 && healed < Math.round(state.teamHpMax * 0.15), "suppression 应压低治疗量")

  // 敌方回合末 regen 回血 + suppression apPenalty 扣 1 AP
  state.enemy.hp = 50_000
  state.ap = 2 // 不触发空转 +1
  assert.equal(endTurn(state), null)
  assert.equal(state.enemy.hp, 60_000, "regen 应回复 10% 最大生命")
  assert.equal(state.ap, 3, "原 AP 2 + 基础恢复 2 - 压制 1 = 3")

  // 挂 heal_block 后 regen 被阻止
  applyEnemyStatusById(state, "heal_block", 2)
  state.enemy.hp = 50_000
  assert.equal(endTurn(state), null)
  assert.equal(state.enemy.hp, 50_000, "heal_block 应阻止敌方 regen 回血")
})

const moveIdsOf = (intents: { id: string }[]) =>
  intents.map((i) => i.id.slice(0, i.id.lastIndexOf("-", i.id.lastIndexOf("-") - 1)))

check("3. AI 新条件、cooldown/maxUses 节流与单卡 stun/silence 效果", () => {
  const spec = makeBaseSpec()
  spec.enemy.ai = {
    moves: {
      healMove: { kind: "heal", label: "自愈", element: "light", power: 0, hits: 0, healPct: 0.1, desc: "" },
      punishDef: { kind: "magic", label: "破盾重击", element: "dark", power: 1.0, hits: 1, status: "stun", cooldown: 2, maxUses: 1, desc: "" },
      jab: { kind: "attack", label: "轻击", element: "physical", power: 0.4, hits: 1, desc: "" },
    },
    script: [
      { when: { all: [{ hpBelow: 0.8 }, { notHasStatus: "heal_block" }] }, use: "healMove" },
      { when: { playerDefenseAtLeast: 1 }, use: "punishDef" },
      { otherwise: "jab" },
    ],
  }
  const state = createBattle(
    spec,
    [{ uid: 1, cardId: "m1", face: mageFace }],
    { seed: "b3", apMax: 6, bench: [{ uid: 2, cardId: "s1", face: supportFace }] },
  )

  // 初始未防御、满血：只出 jab
  assert.deepEqual(moveIdsOf(intentsFor(spec.enemy.ai, state)), ["jab"])

  // 敌方半血且没有 heal_block → 出 healMove
  state.enemy.hp = 50_000
  assert.deepEqual(moveIdsOf(intentsFor(spec.enemy.ai, state)), ["healMove", "jab"])

  // 敌方半血但有 heal_block → 跳过 healMove
  applyEnemyStatusById(state, "heal_block", 2)
  assert.deepEqual(moveIdsOf(intentsFor(spec.enemy.ai, state)), ["jab"])

  // 我方抬防御 >= 1 → 触发 punishDef（并覆盖 otherwise 的 jab）
  state.defenseTier = 1
  assert.deepEqual(moveIdsOf(intentsFor(spec.enemy.ai, state)), ["punishDef"])

  // 直接模拟刷新意图并结束回合，敌方执行 punishDef 对我方单卡施加 stun
  state.enemy.intents = intentsFor(spec.enemy.ai, state)
  assert.equal(endTurn(state), null)
  assert.equal(state.enemy.moveUses?.punishDef, 1)
  assert.ok(state.cards[0]!.statuses.some((s) => s.id === "stun"), "punishDef 应给目标单卡挂上 stun")
  assert.match(canUseSkillReason(state, 0, "mage_zero_ice") ?? "", /眩晕/)

  // 解锁换人后换上替补救场，再把防御抬起，因为 maxUses=1，punishDef 不再触发而是回落到 jab
  state.freeSwap = true
  assert.equal(swapBattleCard(state, 0, 2), null)
  state.defenseTier = 1
  assert.deepEqual(moveIdsOf(intentsFor(spec.enemy.ai, state)), ["jab"])

  // 验证 evalCondition 支持 playerHpBelow / shieldBroken
  state.teamHp = Math.round(state.teamHpMax * 0.3)
  state.enemy.shield = 0
  assert.equal(evalCondition({ all: [{ playerHpBelow: 0.5 }, { shieldBroken: true }] }, state), true)
})

check("4. mapGeneratorSchema 支持最高 30 层", () => {
  const parsed = mapGeneratorSchema.parse({
    layers: 30,
    battles: [{ encounter: "tutorial-ghost" }],
    bosses: [{ encounter: "colossus-metronome" }],
  })
  assert.equal(parsed.layers, 30)
})

check("5. flee 钩子（turnsAfterTrigger: 2 与即时撤退）及 AI fleeTriggered 条件", () => {
  const spec = makeBaseSpec({
    flee: {
      hpRatio: 0.5,
      turnsAfterTrigger: 2,
      triggerLine: "敌方准备撤退！",
      fleeLine: "敌方溜走了！",
    },
  })
  spec.enemy.ai = {
    moves: {
      tauntMove: { kind: "buff", label: "嘴硬拖延", element: "dark", power: 0, hits: 0, desc: "" },
      jab: { kind: "attack", label: "轻击", element: "physical", power: 0.4, hits: 1, desc: "" },
    },
    script: [
      { when: { fleeTriggered: true }, use: "tauntMove" },
      { otherwise: "jab" },
    ],
  }
  const state = createBattle(spec, [{ uid: 1, cardId: "m1", face: mageFace }], { seed: "f1", apMax: 6 })
  assert.equal(state.fleeTriggered, undefined)
  assert.deepEqual(moveIdsOf(intentsFor(spec.enemy.ai, state)), ["jab"])

  // 把血打到 50% 以下触发撤退钩子
  state.enemy.hp = 50_000
  assert.equal(playSkill(state, 0, "mage_zero_ice"), null)
  assert.equal(state.fleeTriggered, true)
  assert.equal(state.fleeTurnsLeft, 2)
  assert.equal(state.phase, "player")
  assert.deepEqual(moveIdsOf(intentsFor(spec.enemy.ai, state)), ["tauntMove"])

  // 经过第 1 个敌方回合：fleeTurnsLeft 降为 1，继续战斗
  assert.equal(endTurn(state), null)
  assert.equal(state.fleeTurnsLeft, 1)
  assert.equal(state.phase, "player")

  // 经过第 2 个敌方回合：fleeTurnsLeft 归零，以撤退胜利结束
  assert.equal(endTurn(state), null)
  assert.equal(state.fleeTurnsLeft, 0)
  assert.equal(state.enemyFled, true)
  assert.equal(state.phase, "won")
  assert.ok(state.log.some((l) => l.includes("敌方溜走了")))
})

check("6. ambush 开局偷袭（扣血、上状态、扣 AP、叠敌方蓄力）", () => {
  const spec = makeBaseSpec({
    supports: [
      { id: "sup-chg", name: "蓄力槽", kind: "charge", element: "fire", stacks: 0, maxStacks: 3, tier: 1, permanent: true, roleText: "" },
    ],
    ambush: {
      label: "暗影突袭",
      power: 0.8,
      element: "dark",
      status: "fear",
      apPenalty: 1,
      enemyCharge: 2,
    },
  })
  const state = createBattle(spec, [{ uid: 1, cardId: "m1", face: mageFace }], { seed: "a1", apMax: 6 })
  assert.ok(state.teamHp < state.teamHpMax, "ambush 应扣减开局 teamHp")
  assert.ok(state.teamStatuses.some((s) => s.id === "fear"), "ambush 应施加 fear 状态")
  assert.equal(state.ap, 1, "开局 2 AP 扣减 1 应剩 1 AP")
  assert.equal(state.enemySupports[0]?.stacks, 2, "ambush 应叠加 2 层 enemyCharge")
  assert.ok(state.log.some((l) => l.includes("暗影突袭")))
})

console.log(`\n全部 ${count} 项测试通过`)
