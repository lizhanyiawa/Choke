import {
  armorSupportTier,
  incomingDamageFactor,
  manualDefenseTier,
  playerResist,
} from "@choke/shared/battle/engine"
import type { BattleState, EnemyIntent, StatusEffect } from "@choke/shared/battle/types"

const DOT_IDS = new Set(["burn", "poison", "bleed", "curse"])
const DAMAGING_KINDS = new Set<EnemyIntent["kind"]>(["attack", "magic", "heavy_phys", "heavy_magic"])

export interface DotPreviewTarget {
  hp: number
  hpMax: number
  side: "enemy" | "party"
  /** 我方是否有「耐力跑」等降低持续伤害的特质在场 */
  marathon?: boolean
}

export interface DotForecast {
  amount: number
  orderHint: string
}

/** 计算持续伤害状态在回合末的预计跳字与结算顺序（口径与 engine turn.ts 一致） */
export function estimateDotDamage(status: StatusEffect, target: DotPreviewTarget): DotForecast | null {
  if (!DOT_IDS.has(status.id)) return null

  const stacks = status.stacks ?? 1
  let amount = 0

  if (target.side === "enemy") {
    if (status.id === "burn") amount = Math.round(target.hpMax * 0.03)
    else if (status.id === "poison") amount = Math.round(target.hp * 0.03)
    else if (status.id === "bleed") amount = Math.round(target.hpMax * 0.01 * stacks)
    else if (status.id === "curse" && status.turns === 1) amount = Math.round(target.hp * 0.15)
    if (amount <= 0) return null
    return {
      amount,
      orderHint: "结算顺序：敌方先行动 → 回合末结算持续伤害",
    }
  }

  if (status.id === "burn" || status.id === "poison" || status.id === "bleed") {
    const dotMult = target.marathon ? 0.75 : 1
    amount = Math.round(target.hpMax * 0.03 * stacks * dotMult)
    if (amount <= 0) return null
    return {
      amount,
      orderHint: "结算顺序：敌方先行动 → 回合末结算持续伤害",
    }
  }

  return null
}

export function formatShortDamage(amount: number): string {
  if (amount >= 10000) return `${(amount / 10000).toFixed(amount >= 100000 ? 0 : 1)}w`
  if (amount >= 1000) return `${(amount / 1000).toFixed(1)}k`
  return String(amount)
}

export type ThreatLevel = "none" | "danger" | "lethal"

export interface EnemyThreatEstimate {
  low: number
  high: number
  partyHp: number
  ratio: number
  level: ThreatLevel
  reductionPct: number
  manualTier: number
  armorTier: number
  activeCount: number
}

function enemySupportAuraBonus(state: BattleState, stat: "atk" | "int"): number {
  return state.enemySupports
    .filter((s) => s.kind === "aura" && !s.bannedTurns && (s.stat === stat || (s.stat === "atk" && stat === "int")))
    .reduce((max, s) => Math.max(max, s.amount ?? s.pct ?? 0), 0)
}

/** 粗略估算敌方下回合未被打断意图的合计伤害区间与致命风险等级 */
export function estimateEnemyThreat(state: BattleState, currentPartyHp?: number): EnemyThreatEstimate {
  const partyHp = currentPartyHp ?? state.teamHp
  const manualTier = manualDefenseTier(state)
  const armorTier = armorSupportTier(state)

  if (state.enemy.hardControl) {
    return {
      low: 0,
      high: 0,
      partyHp,
      ratio: 0,
      level: "none",
      reductionPct: 0,
      manualTier,
      armorTier,
      activeCount: 0,
    }
  }

  const living = state.cards.filter((c) => !c.down)
  const activeIntents = state.enemy.intents.filter(
    (intent) => !intent.interrupted && DAMAGING_KINDS.has(intent.kind) && intent.power > 0,
  )
  if (living.length === 0 || activeIntents.length === 0) {
    return {
      low: 0,
      high: 0,
      partyHp,
      ratio: 0,
      level: "none",
      reductionPct: 0,
      manualTier,
      armorTier,
      activeCount: 0,
    }
  }

  const taunter = living.find((c) => c.taunt)
  const tanks = living.filter((c) => c.job === "tank")
  const enemyWeaken = state.enemy.statuses.some((s) => s.id === "weaken") ? -0.2 : 0
  const enemyEnrage = state.enemy.statuses.some((s) => s.id === "enrage") ? 0.4 : 0
  const chargeUnit = state.enemySupports.find((s) => s.kind === "charge")
  const chargeBoost = (chargeUnit?.stacks ?? 0) * 0.18

  let rawTotal = 0
  let weightedRed = 0
  let redWeight = 0

  for (const intent of activeIntents) {
    const magic = intent.element !== "physical"
    const baseStat = magic ? state.enemy.int : state.enemy.atk
    const aura = enemySupportAuraBonus(state, magic ? "int" : "atk")
    const rawAtk = baseStat * Math.max(0.3, 1 + state.enemy.buff + aura + enemyWeaken + enemyEnrage + chargeBoost)
    const hits = Math.max(1, intent.hits)

    const pool = taunter ? [taunter] : intent.causesDown && tanks.length > 0 ? tanks : living
    let intentAvg = 0
    let intentIncomingAvg = 0

    for (const card of pool) {
      const def = playerResist(state, card, magic)
      const hasSd = Boolean(card.modFx?.kinds.includes("SD"))
      const hasHr = Boolean(card.modFx?.kinds.includes("HR"))
      const hasHrSd = Boolean(card.modFx?.synergies.includes("hr-sd"))
      const takenMult =
        (hasHr ? 1.1 : 1) *
        (hasHrSd ? 1.15 : 1) *
        (card.trait === "hr_masochist" ? 1.02 : 1)
      const incoming = incomingDamageFactor(state, def, baseStat, hasSd, card)
      intentIncomingAvg += incoming
      intentAvg += Math.max(1, Math.round(rawAtk * intent.power * incoming * takenMult)) * hits
    }

    const avg = intentAvg / pool.length
    const avgIncoming = intentIncomingAvg / pool.length
    rawTotal += avg
    weightedRed += (1 - avgIncoming) * avg
    redWeight += avg
  }

  const low = Math.max(1, Math.round(rawTotal * 0.95))
  const high = Math.max(low, Math.round(rawTotal * 1.05))
  const reductionPct = redWeight > 0 ? Math.max(0, Math.round((weightedRed / redWeight) * 100)) : 0
  const ratio = partyHp > 0 ? high / partyHp : high > 0 ? 99 : 0
  const level: ThreatLevel = partyHp > 0 && high >= partyHp ? "lethal" : ratio >= 0.85 ? "danger" : "none"

  return {
    low,
    high,
    partyHp,
    ratio,
    level,
    reductionPct,
    manualTier,
    armorTier,
    activeCount: activeIntents.length,
  }
}
