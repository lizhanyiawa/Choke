// M5 双轨 Bot 对照验收：同练度下 DumbBot（无脑贪高倍率）vs SmartBot（按机制优先级配队与出招）
import assert from "node:assert/strict"

import { applyAction } from "@choke/shared/battle/actions"
import type { EncounterSpec } from "@choke/shared/battle/content"
import {
  canSwapCardReason,
  canUseSkillReason,
  createBattle,
  endTurn,
  hasLegalAction,
  type BattleInputCard,
} from "@choke/shared/battle/engine"
import type { BattleState } from "@choke/shared/battle/types"
import type { SkillDef } from "@choke/shared/skills"

import { face, inputs, MAX_TURNS } from "./lib/battle-bot"

const DOT_IDS = new Set(["burn", "poison", "bleed", "curse"])

/** 笨蛋脚本：无视机制与标签，只挑能买得起的最高 power 伤害技乱打 */
function runDumbBot(spec: EncounterSpec, field: BattleInputCard[], bench: BattleInputCard[], seed: string): boolean {
  const state = createBattle(spec, field, { seed, apMax: 10, bench })
  let guard = 0
  while (state.phase === "player" && state.turn <= MAX_TURNS && guard < 400) {
    guard += 1
    let acted = false
    while (hasLegalAction(state)) {
      const candidates: { card: number; skill: SkillDef; score: number }[] = []
      for (let i = 0; i < state.cards.length; i += 1) {
        for (const s of state.cards[i]!.skills) {
          if (canUseSkillReason(state, i, s.id) !== null) continue
          if (s.kind === "damage") {
            candidates.push({ card: i, skill: s, score: (s.power ?? 1) * (s.hits ?? 1) })
          }
        }
      }
      candidates.sort((a, b) => b.score - a.score)
      const pick = candidates[0]
      if (!pick) break
      if (applyAction(state, { type: "skill", card: pick.card, skill: pick.skill.id }) !== null) break
      acted = true
    }
    if (state.phase !== "player") break
    const err = endTurn(state)
    if (err || (!acted && state.ap === state.apMax && state.turn >= MAX_TURNS)) break
  }
  return state.phase === "won"
}

/**
 * 聪明脚本（5 条固定优先级）：
 * 1. 解控保命：有人石化则优先净化；敌方蓄力/大招威胁则打断或开次数盾/替死
 * 2. 拆关键支援：敌方有可拆的物免/魔免/再生/护甲（tier ≤ 2）→ 匹配词条纯驱散优先
 * 3. 禁疗反制：敌方有再生支援且未中禁疗 → 优先上 heal_block
 * 4. 睡眠保护 + 状态铺垫 → 引爆：敌方睡眠时不乱用 0 费小刀，攒高倍或引爆破醒；有 DOT ≥ 2 或可引爆时放引爆技
 * 5. 第 8 回合后残局接力：场上主力高累积/残血/被控时触发换人
 */
function runSmartBot(spec: EncounterSpec, field: BattleInputCard[], bench: BattleInputCard[], seed: string): boolean {
  const state = createBattle(spec, field, { seed, apMax: 10, bench })
  let guard = 0
  while (state.phase === "player" && state.turn <= MAX_TURNS && guard < 500) {
    guard += 1
    while (hasLegalAction(state)) {
      const action = pickSmartAction(state)
      if (!action) break
      if (applyAction(state, action) !== null) break
    }
    if (state.phase !== "player") break
    if (endTurn(state)) break
  }
  return state.phase === "won"
}

function pickSmartAction(state: BattleState) {
  const findSkill = (pred: (s: SkillDef, cardIdx: number) => boolean) => {
    for (let i = 0; i < state.cards.length; i += 1) {
      for (const s of state.cards[i]!.skills) {
        if (canUseSkillReason(state, i, s.id) === null && pred(s, i)) {
          return { type: "skill" as const, card: i, skill: s.id }
        }
      }
    }
    return null
  }

  // 1. 有人被石化/中毒太深 → 净化
  const hasPetrify = state.cards.some((c) => !c.down && c.statuses.some((s) => s.id === "petrify"))
  if (hasPetrify || state.teamHp < state.teamHpMax * 0.45) {
    const heal = findSkill((s) => s.kind === "heal" && (hasPetrify ? Boolean(s.cleanse) : true))
    if (heal) return heal
  }

  // 1b. 敌方有高威胁意图且尚未开次数盾/替死 → 开次数盾或打断
  const hasBarrier = state.playerSupports.some((s) => s.kind === "barrier" && (s.stacks ?? 0) > 0)
  const dangerous = state.enemy.intents.some((i) => !i.interrupted && (i.causesDown || i.power >= 2.0))
  if (dangerous && !hasBarrier) {
    const barrier = findSkill((s) => s.kind === "summon" && s.supportDef?.kind === "barrier")
    if (barrier) return barrier
    const interrupt = findSkill((s) => s.kind === "interrupt")
    if (interrupt) return interrupt
  }

  // 2. 拆敌方可拆支援（优先纯驱散且词条匹配）
  const removable = state.enemySupports.find((s) => (s.tier ?? 1) <= 2 && s.kind !== "shell")
  if (removable) {
    const dispel = findSkill(
      (s) =>
        s.kind === "debuff" &&
        Boolean(s.clearEnemySupports) &&
        (s.breakTier ?? 1) >= (removable.tier ?? 1) &&
        (!removable.lockTag || Boolean(s.breakTags?.includes(removable.lockTag))),
    )
    if (dispel) return dispel
  }

  // 3. 敌方有再生支援且未被禁疗 → 上 heal_block
  const hasRegen = state.enemySupports.some((s) => s.kind === "regen" && !s.bannedTurns)
  const enemyBlocked = state.enemy.statuses.some((s) => s.id === "heal_block")
  if (hasRegen && !enemyBlocked) {
    const hb = findSkill((s) => s.statusId === "heal_block")
    if (hb) return hb
  }

  // 4. 上军师 / 毒强化支援
  if (!state.playerSupports.some((s) => s.kind === "strategist")) {
    const strat = findSkill((s) => s.kind === "summon" && s.supportDef?.kind === "strategist")
    if (strat) return strat
  }
  if (!state.playerSupports.some((s) => s.kind === "poison_boost")) {
    const pb = findSkill((s) => s.kind === "summon" && s.supportDef?.kind === "poison_boost")
    if (pb) return pb
  }

  // 5. 状态引爆（DOT ≥ 2 种时）
  const dotCount = state.enemy.statuses.filter((s) => DOT_IDS.has(s.id) && s.turns > 0).length
  if (dotCount >= 2) {
    const det = findSkill((s) => Boolean(s.detonateDot))
    if (det) return det
  }

  // 6. 敌方睡眠时禁止乱用低倍技能打醒，留给高倍核爆；否则正常铺 DOT / 远程打浮空 / 高倍输出
  const sleeping = state.enemy.hardControl === "sleep"
  const isAir = state.enemy.traits.includes("air")
  const hasPhysWard = state.enemySupports.some((s) => s.kind === "ward" && s.wardKind === "physical" && (s.pct ?? 0) >= 0.9)

  if (!sleeping) {
    const dotApply = findSkill(
      (s) =>
        (s.statusId === "poison" || s.statusId === "burn") &&
        !state.enemy.statuses.some((st) => st.id === s.statusId),
    )
    if (dotApply) return dotApply
  }

  // 选最有效输出技（避开被物免/浮空克制的近战物理）
  let best: { card: number; skill: string; score: number } | null = null
  for (let i = 0; i < state.cards.length; i += 1) {
    for (const s of state.cards[i]!.skills) {
      if (canUseSkillReason(state, i, s.id) !== null) continue
      if (s.kind !== "damage") continue
      if (sleeping && (s.power ?? 0) < 2.0) continue
      if (hasPhysWard && s.element === "physical") continue
      const isMelee = (s.attackType ?? (s.element !== "physical" && (state.cards[i]!.job === "mage" || state.cards[i]!.job === "support") ? "magic" : "melee")) === "melee"
      if (isAir && isMelee) continue
      const score = (s.power ?? 1) * (s.hits ?? 1) * (s.slayerTrait && state.enemy.traits.includes(s.slayerTrait) ? 1.5 : 1)
      if (!best || score > best.score) best = { card: i, skill: s.id, score }
    }
  }
  if (best) return { type: "skill" as const, card: best.card, skill: best.skill }

  // 7. 第 8 回合后若场上有人被石化或单次技用完，换替补接力
  if (state.turn >= 8) {
    for (let i = 0; i < state.cards.length; i += 1) {
      const c = state.cards[i]!
      if (!c.statuses.some((s) => s.id === "petrify") && !c.down) continue
      for (const b of state.bench) {
        if (canSwapCardReason(state, i, b.uid) === null) {
          return { type: "swap" as const, slot: i, benchUid: b.uid }
        }
      }
    }
  }

  if (state.ap >= 1 && state.defenseTier < 2) {
    return { type: "defend" as const }
  }
  return null
}

// ---------- 构造典型机制门神 Boss 遭遇（同练度对比） ----------
const bossEncounter: EncounterSpec = {
  id: "m5-mech-boss",
  summary: "M5 机制验证 Boss",
  background: "test",
  recommend: { elements: ["fire", "thunder"], skills: ["war_dispel_armor", "war_heal_block"] },
  healSoftCap: 1.5,
  stars: [{ type: "turnsAtMost", value: 20 }, { type: "noDown" }, { type: "apSpentAtMost", value: 80 }],
  enemy: {
    id: "m5-boss",
    name: "高空畸变守门人",
    title: "机制锁测试 Boss",
    tier: "boss",
    element: "metal",
    weaknesses: ["fire", "thunder"],
    hiddenWeaknesses: [],
    weaknessWindows: [],
    traits: ["air"],
    stats: {
      hp: 260_000,
      atk: 12_000,
      int: 10_000,
      def: 1_500,
    },
    ai: {
      moves: {
        dive: { kind: "attack", label: "高空俯冲", desc: "单体强击", element: "physical", power: 2.0, hits: 1, causesDown: true },
        petrify: { kind: "debuff", label: "晶体固化", desc: "石化目标", element: "earth", power: 0.4, hits: 1, status: "petrify" },
      },
      script: [
        { always: "dive" },
        { always: "petrify" },
      ],
    },
  },
  supports: [
    {
      id: "m5-ward-phys",
      name: "近战绝对屏障",
      kind: "ward",
      wardKind: "physical",
      pct: 1.0,
      element: "earth",
      tier: 2,
      lockTag: "armor_break",
      permanent: true,
      roleText: "完全物理免疫（强度2·需破甲纯驱散）",
    },
    {
      id: "m5-regen",
      name: "永动再生核心",
      kind: "regen",
      element: "wood",
      healPct: 0.12,
      tier: 3,
      permanent: true,
      roleText: "每回合回血 12%（不可拆·需禁疗）",
    },
    {
      id: "m5-ward-magic",
      name: "元素抗性结界",
      kind: "ward",
      wardKind: "magic",
      pct: 0.65,
      element: "dark",
      tier: 2,
      lockTag: "magic_break",
      permanent: true,
      roleText: "法术/元素减伤 65%（强度2·需破魔纯驱散）",
    },
  ],
}

// 笨蛋队：7 人纯高面板近战物理输出（无纯驱散、无禁疗、无远程）
const dumbField = inputs(
  [
    face("d-tank", "tank", "L", 70, 2, ["warden_bash", "warden_hold", "warden_spike"]),
    face("d-war1", "warrior", "L", 70, 2, ["ult_war_metal", "breaker_rift", "breaker_swift"]),
    face("d-war2", "warrior", "L", 70, 2, ["ult_war_earth", "paladin_smite", "paladin_judgment"]),
    face("d-war3", "warrior", "L", 70, 2, ["paladin_smite", "breaker_rift", "breaker_counter"]),
    face("d-war4", "warrior", "L", 70, 2, ["ult_war_metal", "paladin_judgment", "paladin_aura"]),
    face("d-sup1", "support", "L", 70, 2, ["healer_heal", "bard_anthem", "bard_aura"]),
    face("d-sup2", "support", "L", 70, 2, ["healer_plus", "bard_inspire", "bard_anthem"]),
  ],
  1000,
)
const dumbBench = inputs([face("d-b1", "warrior", "E", 70, 2, ["paladin_smite"])], 1100)

// 聪明队：同 Lv.70 7 人 E~L 混编，带纯破甲/破魔驱散 + 禁疗 + 远程打浮空 + 毒烧铺垫 + 状态引爆 + 净化/次数盾
const smartField = inputs(
  [
    face("s-tank", "tank", "E", 70, 2, ["tank_barrier_basic", "tank_aim_ice", "warden_hold"]),
    face("s-war1", "warrior", "L", 70, 2, ["war_dispel_armor", "war_heal_block", "war_aim_fire"]),
    face("s-war2", "warrior", "L", 70, 2, ["war_aim_thunder", "war_detonate_strike", "war_sure_strike"]),
    face("s-mage1", "mage", "L", 70, 2, ["mage_poison_boost", "warlock_flame", "mage_detonate_thunder"]),
    face("s-mage2", "mage", "E", 70, 2, ["mage_dispel_magic", "warlock_starfire", "binder_focus"]),
    face("s-sup1", "support", "E", 70, 2, ["healer_cleanse", "sup_strategist_l", "healer_heal"]),
    face("s-sup2", "support", "E", 70, 2, ["mage_heal_block", "ult_war_wood", "bard_aura"]),
  ],
  2000,
)
const smartBench = inputs([face("s-b1", "mage", "E", 70, 2, ["warlock_frost", "healer_cleanse"])], 2100)

const TRIALS = 10
let dumbWins = 0
let smartWins = 0
for (let i = 0; i < TRIALS; i += 1) {
  if (runDumbBot(bossEncounter, dumbField, dumbBench, `m5-dumb-${i}`)) dumbWins += 1
  if (runSmartBot(bossEncounter, smartField, smartBench, `m5-smart-${i}`)) smartWins += 1
}

console.log(`M5 双轨验收：DumbBot 胜率 ${dumbWins}/${TRIALS} (${(dumbWins / TRIALS) * 100}%) vs SmartBot 胜率 ${smartWins}/${TRIALS} (${(smartWins / TRIALS) * 100}%)`)
assert.ok(dumbWins <= 1, `DumbBot 不应打赢机制 Boss，实际 ${dumbWins}/${TRIALS}`)
assert.ok(smartWins >= 9, `SmartBot 胜率应 ≥ 90%，实际 ${smartWins}/${TRIALS}`)
