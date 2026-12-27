import type { AttackType } from "./battle/types"
import { LINEUP_ORDER } from "./lineup"
import { skillById } from "./skills"
import type { Element, Job, Rarity } from "./types"

/**
 * 一键配队：从一堆卡里挑出一队，按品质、属性、职业、侧面支援筛选。
 * 手动配队的筛选和一键配队共用 traitsOf，保证两边看到的属性和支援一致。纯函数，同样的输入永远得到同样的结果。
 */

export interface CardTraits {
  /** 卡上所有技能的属性（去重） */
  elements: Element[]
  /** 有没有技能挂着侧面支援 */
  sideSupport: boolean
  /** 技能强度：卡上技能 power 之和（没写 power 的按 0） */
  skillStrength: number
}

export function traitsOf(skillIds: readonly string[]): CardTraits {
  const elements = new Set<Element>()
  let sideSupport = false
  let skillStrength = 0
  for (const id of new Set(skillIds)) {
    const def = skillById(id)
    if (!def) continue
    elements.add(def.element)
    if (def.supportDef) sideSupport = true
    skillStrength += def.power ?? 0
  }
  return { elements: [...elements], sideSupport, skillStrength }
}

export interface AutoCard {
  key: number
  job: Job
  rarity: Rarity
  power: number
  skillIds: readonly string[]
}

export interface AutoFilter {
  rarities?: readonly Rarity[]
  jobs?: readonly Job[]
  /** 卡上任一技能是这些属性即可 */
  elements?: readonly Element[]
  sideSupportOnly?: boolean
}

/** 上场默认 4 张（基础槽位数）；调用方知道真实槽位数时通过 options.fieldSize 传入 */
const DEFAULT_FIELD_SIZE = 4

/** 主动攻击技的性价比门槛：倍率 × 段数 ÷ max(AP, 1)，中位数约 0.8 */
export const BURST_EFFICIENCY = 0.8
/** 属性覆盖至少要凑到几种才算不单一 */
export const MIN_ELEMENT_COVER = 3

/** 一张卡在阵容里能担的职责，只看技能不看战力 */
export interface RoleProfile {
  /** 主动技能数（被动不算） */
  activeSkills: number
  /** 主动攻击技数（kind = damage 且不是被动） */
  attackSkills: number
  /** 最划算的主动攻击技的性价比，没有攻击技为 0 */
  burst: number
  /** 主动攻击技覆盖的属性（去重） */
  attackElements: Element[]
  /** 主动攻击技覆盖的攻击方式（近战 / 远程 / 法术，去重） */
  attackTypes: AttackType[]
  /** 主动技能里的最低 AP 费用；全被动时为 null */
  minActiveAp: number | null
  /** 是否有 0 AP 主动技（免费垫 Combo 润滑剂） */
  hasZeroAp: boolean
  /** 是否有 1–2 AP 的低费主动技 */
  hasLowAp: boolean
  /** 是否有 >= 3 AP 的中高费主动技 */
  hasHighAp: boolean
  /** 续航减伤：治疗、防御、替死/嘲讽、复活、次数盾、被动回血，或者本身是坦克 */
  sustain: boolean
  /** 增益辅助：增益、回 AP、减益、控制、打断、驱散、净化、禁疗 */
  support: boolean
  /** 能否拆除敌方侧面支援 */
  hasDispel: boolean
  /** 能否净化我方负面状态 */
  hasCleanse: boolean
  /** 能否施加禁疗 */
  hasAntiRegen: boolean
  /** 能否挂 DOT 持续伤害 */
  hasDot: boolean
  /** 能否引爆 DOT */
  hasDetonate: boolean
}

const SUPPORT_KINDS = new Set(["buff", "ap", "debuff", "control", "interrupt"])
const SUSTAIN_KINDS = new Set(["heal", "guard", "taunt"])
const DOT_STATUSES = new Set(["poison", "burn", "bleed", "curse"])

const profileCache = new Map<string, RoleProfile>()

export function roleProfileOf(skillIds: readonly string[], job?: Job): RoleProfile {
  const cacheKey = `${job ?? ""}|${skillIds.join(",")}`
  const cached = profileCache.get(cacheKey)
  if (cached) return cached
  const profile = computeProfile(skillIds, job)
  if (profileCache.size > 5000) profileCache.clear()
  profileCache.set(cacheKey, profile)
  return profile
}

function computeProfile(skillIds: readonly string[], job: Job | undefined): RoleProfile {
  let activeSkills = 0
  let attackSkills = 0
  let burst = 0
  let minActiveAp: number | null = null
  let hasZeroAp = false
  let hasLowAp = false
  let hasHighAp = false
  let sustain = job === "tank"
  let support = false
  let hasDispel = false
  let hasCleanse = false
  let hasAntiRegen = false
  let hasDot = false
  let hasDetonate = false
  const attackElements = new Set<Element>()
  const attackTypes = new Set<AttackType>()
  for (const id of new Set(skillIds)) {
    const def = skillById(id)
    if (!def) continue
    if (def.passive || def.kind === "passive") {
      if ((def.regenPct ?? 0) > 0 || (def.teamDamageReduce ?? 0) > 0) sustain = true
      continue
    }
    activeSkills += 1
    minActiveAp = minActiveAp === null ? def.ap : Math.min(minActiveAp, def.ap)
    if (def.ap === 0) hasZeroAp = true
    if (def.ap <= 2) hasLowAp = true
    if (def.ap >= 3) hasHighAp = true
    if (def.kind === "damage" && (def.power ?? 0) > 0) {
      attackSkills += 1
      attackElements.add(def.element)
      const atkType: AttackType =
        def.attackType ?? (def.element !== "physical" && (job === "mage" || job === "support") ? "magic" : "melee")
      attackTypes.add(atkType)
      burst = Math.max(burst, ((def.power ?? 0) * (def.hits ?? 1)) / Math.max(def.ap, 1))
    }
    if (
      SUSTAIN_KINDS.has(def.kind) ||
      Boolean(def.revive) ||
      def.supportDef?.kind === "barrier" ||
      def.supportDef?.kind === "armor"
    ) {
      sustain = true
    }
    if (SUPPORT_KINDS.has(def.kind) || def.cleanse || (def.clearEnemySupports ?? 0) > 0 || def.statusId === "heal_block") {
      support = true
    }
    if ((def.clearEnemySupports ?? 0) > 0) hasDispel = true
    if (def.cleanse) hasCleanse = true
    if (def.statusId === "heal_block") hasAntiRegen = true
    if (def.statusId && DOT_STATUSES.has(def.statusId)) hasDot = true
    if (def.detonateDot) hasDetonate = true
  }
  return {
    activeSkills,
    attackSkills,
    burst,
    attackElements: [...attackElements],
    attackTypes: [...attackTypes],
    minActiveAp,
    hasZeroAp,
    hasLowAp,
    hasHighAp,
    sustain,
    support,
    hasDispel,
    hasCleanse,
    hasAntiRegen,
    hasDot,
    hasDetonate,
  }
}

export type Duty = "attack" | "sustain" | "support"

export interface AutoPick {
  key: number
  job: Job
  /** field = 上场；bench = 替补 */
  slot: "field" | "bench"
  /** 这张卡在这个阵容里担的职责（可以不止一个，可以为空） */
  duties: Duty[]
  traits: CardTraits
}

export interface AutoOptions {
  /** 上场几张，默认 4；其余算替补 */
  fieldSize?: number
  /** 当前配置的 AP 上限，用于约束与平衡低/高费技能配比 */
  apCap?: number
  /** 主动换人解锁回合（默认 8；>1 时首发更保守自洽，替补偏残局接力与兜底） */
  swapUnlockTurn?: number
}

interface Entry {
  card: AutoCard
  traits: CardTraits
  profile: RoleProfile
  /** 战力相对候选里最高战力的比例，0~1 */
  rel: number
}

function dutiesOf(profile: RoleProfile): Duty[] {
  const duties: Duty[] = []
  if (profile.attackSkills > 0) duties.push("attack")
  if (profile.sustain) duties.push("sustain")
  if (profile.support) duties.push("support")
  return duties
}

function attackElementsOf(entries: readonly Entry[]): Set<Element> {
  const set = new Set<Element>()
  for (const entry of entries) entry.profile.attackElements.forEach((el) => set.add(el))
  return set
}

function attackTypesOf(entries: readonly Entry[]): Set<AttackType> {
  const set = new Set<AttackType>()
  for (const entry of entries) entry.profile.attackTypes.forEach((t) => set.add(t))
  return set
}

/**
 * 上场阵容的评分：以“标准而保守、什么基础工具都有一点”为目标。
 * 主力输出 > 续航 > 辅助 > 攻击类型覆盖（防纯近战卡浮空/物免） > 属性覆盖 > 职业分散 > 保底功能（0费/拆支援/净化/禁疗） > 战力；
 * 全被动的卡重罚，保证不会带一张只能站桩的卡出门。
 */
function fieldScore(field: readonly Entry[], apCap?: number, swapUnlockTurn = 8): number {
  let score = 0
  const profiles = field.map((entry) => entry.profile)
  const lockedEarly = swapUnlockTurn > 1
  if (profiles.some((p) => p.burst >= BURST_EFFICIENCY)) score += 1000
  else if (profiles.some((p) => p.attackSkills > 0)) score += 500
  // 强力避免全被动卡上场（只有实在没主动卡时才会补位）
  score -= profiles.filter((p) => p.activeSkills === 0).length * 2500
  if (apCap !== undefined) {
    score -= profiles.filter((p) => p.minActiveAp !== null && p.minActiveAp > apCap).length * 1500
  }
  if (profiles.some((p) => p.sustain)) score += lockedEarly ? 360 : 300
  if (profiles.some((p) => p.support)) score += 200
  score += Math.min(profiles.filter((p) => p.attackSkills > 0).length, 2) * 100

  // 攻击类型分散：至少兼顾近战与非近战（远程 / 法术），避免遇浮空或物免结界全员哑火
  const atkTypes = attackTypesOf(field)
  const hasNonMelee = atkTypes.has("ranged") || atkTypes.has("magic")
  if (atkTypes.size >= 2 && hasNonMelee) score += lockedEarly ? 240 : 180
  else if (hasNonMelee) score += 90
  else if (atkTypes.has("melee") && field.length >= 2) score -= lockedEarly ? 180 : 90

  const covered = attackElementsOf(field).size
  score += Math.min(covered, MIN_ELEMENT_COVER) * 150 + Math.max(0, Math.min(covered, 6) - MIN_ELEMENT_COVER) * 30
  score += new Set(field.map((entry) => entry.card.job)).size * 40

  // 标准保守功能兜底：有 0 费垫刀、有拆支援、有净化、有禁疗各给一次保底分；带引爆时鼓励配 DOT
  if (profiles.some((p) => p.hasZeroAp)) score += 120
  if (profiles.some((p) => p.hasDispel)) score += lockedEarly ? 140 : 90
  if (profiles.some((p) => p.hasCleanse)) score += 90
  if (profiles.some((p) => p.hasAntiRegen)) score += 70
  if (profiles.some((p) => p.hasDetonate) && profiles.some((p) => p.hasDot)) score += 100

  // AP 费用曲线均衡：避免全 3-4 费卡手，也避免全 1-2 费缺爆发；AP 上限 <= 6 时收紧纯高费卡数量
  const activeProfiles = profiles.filter((p) => p.activeSkills > 0)
  if (field.length >= 2 && activeProfiles.length >= 2) {
    const lowCount = activeProfiles.filter((p) => p.hasLowAp).length
    const highOnlyCount = activeProfiles.filter((p) => !p.hasLowAp && p.hasHighAp).length
    score += Math.min(lowCount, 2) * 140
    if (lowCount === 0) score -= 220
    if ((apCap ?? 4) >= 3) {
      if (activeProfiles.some((p) => p.hasHighAp)) score += 120
      const highOnlyCap = apCap !== undefined && apCap <= 6 ? 1 : Math.ceil(field.length / 2)
      if (highOnlyCount > highOnlyCap) score -= (highOnlyCount - highOnlyCap) * 90
    }
  }

  score += field.reduce((sum, entry) => sum + entry.rel * 100, 0)
  return score
}

/** 替补的评分：补新属性、补缺的攻击方式与职业、备好第二位续航兜底（换人锁定时权重更高）、不要全被动 */
function benchScore(entry: Entry, team: readonly Entry[], swapUnlockTurn = 8): number {
  const covered = attackElementsOf(team)
  const coveredTypes = attackTypesOf(team)
  const gain = entry.profile.attackElements.filter((el) => !covered.has(el)).length
  const typeGain = entry.profile.attackTypes.filter((t) => !coveredTypes.has(t)).length
  const sameJob = team.filter((member) => member.card.job === entry.card.job).length
  const teamSustainCount = team.filter((member) => member.profile.sustain).length
  let score = entry.rel * 60 + gain * 50 + typeGain * 65
  score += sameJob === 0 ? 80 : sameJob === 1 ? 30 : 0
  if (swapUnlockTurn > 1 && entry.profile.sustain && teamSustainCount < 2) score += 70
  if (entry.profile.activeSkills === 0) score -= 800
  return score
}

const byRank = (a: Entry, b: Entry) =>
  b.card.power - a.card.power || b.traits.skillStrength - a.traits.skillStrength || a.card.key - b.card.key

function toEntries(cards: readonly AutoCard[], filter: AutoFilter): Entry[] {
  const entries = cards
    .filter((card) => !filter.rarities?.length || filter.rarities.includes(card.rarity))
    .filter((card) => !filter.jobs?.length || filter.jobs.includes(card.job))
    .map((card) => ({ card, traits: traitsOf(card.skillIds), profile: roleProfileOf(card.skillIds, card.job), rel: 0 }))
    .filter(({ traits }) => !filter.elements?.length || traits.elements.some((el) => filter.elements!.includes(el)))
    .filter(({ traits }) => !filter.sideSupportOnly || traits.sideSupport)
    .sort(byRank)
  const top = Math.max(1, entries[0]?.card.power ?? 1)
  for (const entry of entries) entry.rel = Math.max(0, entry.card.power) / top
  return entries
}

/** 给上场阵容挑候选：战力前 N，再按职责/机制桶/攻击方式/属性各自保底捞几张，避免低星功能卡被战力榜淹没 */
function candidatePool(ranked: readonly Entry[]): Entry[] {
  const pool = new Map<number, Entry>()
  const add = (entries: readonly Entry[]) => entries.forEach((entry) => pool.set(entry.card.key, entry))
  add(ranked.slice(0, 24))
  add(ranked.filter((e) => e.profile.activeSkills > 0).slice(0, 12))
  add(ranked.filter((e) => e.profile.hasZeroAp).slice(0, 3))
  add(ranked.filter((e) => e.profile.hasLowAp).slice(0, 6))
  add(ranked.filter((e) => e.profile.hasHighAp).slice(0, 6))
  add(ranked.filter((e) => e.profile.burst >= BURST_EFFICIENCY).slice(0, 6))
  add(ranked.filter((e) => e.profile.attackSkills > 0).slice(0, 6))
  add(ranked.filter((e) => e.profile.sustain && e.profile.activeSkills > 0).slice(0, 6))
  add(ranked.filter((e) => e.profile.support).slice(0, 6))
  add(ranked.filter((e) => e.profile.hasDispel).slice(0, 3))
  add(ranked.filter((e) => e.profile.hasCleanse).slice(0, 3))
  add(ranked.filter((e) => e.profile.hasAntiRegen).slice(0, 3))
  add(ranked.filter((e) => e.profile.hasDot).slice(0, 3))
  add(ranked.filter((e) => e.profile.hasDetonate).slice(0, 3))
  for (const atkType of ["melee", "ranged", "magic"] as const) {
    add(ranked.filter((e) => e.profile.attackTypes.includes(atkType)).slice(0, 3))
  }
  for (const job of LINEUP_ORDER) add(ranked.filter((e) => e.card.job === job).slice(0, 3))
  for (const element of new Set(ranked.flatMap((e) => e.profile.attackElements))) {
    add(ranked.filter((e) => e.profile.attackElements.includes(element)).slice(0, 2))
  }
  return [...pool.values()].sort(byRank)
}

function replaceAt<T>(list: readonly T[], index: number, item: T): T[] {
  return list.map((existing, i) => (i === index ? item : existing))
}

/** 从一个起始上场阵容出发，每轮做一次最划算的单卡替换，直到再换不涨分（结果固定） */
function climb(start: Entry[], pool: readonly Entry[], apCap?: number, swapUnlockTurn = 8): Entry[] {
  let field = [...start]
  let score = fieldScore(field, apCap, swapUnlockTurn)
  for (let round = 0; round < 40; round++) {
    let best: { index: number; entry: Entry; score: number } | null = null
    for (let index = 0; index < field.length; index++) {
      for (const entry of pool) {
        if (field.some((member) => member.card.key === entry.card.key)) continue
        const next = replaceAt(field, index, entry)
        const nextScore = fieldScore(next, apCap, swapUnlockTurn)
        if (nextScore > score + 1e-9 && (!best || nextScore > best.score + 1e-9)) {
          best = { index, entry, score: nextScore }
        }
      }
    }
    if (!best) break
    field = replaceAt(field, best.index, best.entry)
    score = best.score
  }
  return field
}

const stationOrder = (a: Entry, b: Entry) =>
  LINEUP_ORDER.indexOf(a.card.job) - LINEUP_ORDER.indexOf(b.card.job) || byRank(a, b)

/**
 * 规则（职能均衡）：
 * 1. 先按筛选条件过滤候选卡，按战力排名。
 * 2. 上场（fieldSize 张，默认 4）按职责评分：至少 1 张高性价比主动攻击技、有续航或减伤、有增益辅助、
 *    攻击属性覆盖 ≥ 3 种、职业分散；全被动卡重罚，只有候选不够时才会上场。战力是最后一项，不是第一项。
 * 3. 替补按「补新属性、补缺的职业」逐张挑，方便战中轮换应对机制。
 * 4. 上场在前、替补在后，各自按站位排好；同样的输入永远得到同样的结果。
 */
export function autoLineup(
  cards: readonly AutoCard[],
  size: number,
  filter: AutoFilter = {},
  options: AutoOptions = {},
): AutoPick[] {
  const ranked = toEntries(cards, filter)
  const fieldSize = Math.min(size, Math.max(0, options.fieldSize ?? DEFAULT_FIELD_SIZE), ranked.length)
  const swapUnlockTurn = options.swapUnlockTurn ?? 8
  const pool = candidatePool(ranked)

  const field = fieldSize > 0 ? climb(pool.slice(0, fieldSize), pool, options.apCap, swapUnlockTurn) : []
  const taken = new Set(field.map((entry) => entry.card.key))
  const bench: Entry[] = []
  while (field.length + bench.length < size) {
    const team = [...field, ...bench]
    let best: Entry | null = null
    let bestScore = -Infinity
    for (const entry of ranked.slice(0, 60)) {
      if (taken.has(entry.card.key)) continue
      const score = benchScore(entry, team, swapUnlockTurn)
      if (score > bestScore + 1e-9) {
        best = entry
        bestScore = score
      }
    }
    if (!best) break
    bench.push(best)
    taken.add(best.card.key)
  }

  const pick = (slot: AutoPick["slot"]) => (entry: Entry): AutoPick => ({
    key: entry.card.key,
    job: entry.card.job,
    slot,
    duties: dutiesOf(entry.profile),
    traits: entry.traits,
  })
  return [...field.sort(stationOrder).map(pick("field")), ...bench.sort(stationOrder).map(pick("bench"))]
}

// ---------- 阵容体检：给出征准备页的非阻塞提醒用 ----------

export type LineupGapId = "passiveOnly" | "fewAttack" | "noSustain" | "narrowElements"

export interface LineupGap {
  id: LineupGapId
  /** 数量类信息：全被动卡几张 / 有攻击技的卡几张 / 覆盖了几种属性 */
  count: number
  /** 涉及的卡（全被动卡，其余为空） */
  keys: number[]
}

/**
 * 看一个阵容缺什么。field 是上场的卡，bench 是替补（只用来判断属性覆盖和「替补里其实有」）。
 * 上场不满时不下结论，由调用方决定要不要问。
 */
export function lineupGaps(field: readonly AutoCard[], bench: readonly AutoCard[] = []): LineupGap[] {
  if (field.length === 0) return []
  const gaps: LineupGap[] = []
  const profile = (card: AutoCard) => roleProfileOf(card.skillIds, card.job)
  const fieldProfiles = field.map((card) => ({ card, profile: profile(card) }))

  const passive = fieldProfiles.filter(({ profile: p }) => p.activeSkills === 0)
  if (passive.length > 0) gaps.push({ id: "passiveOnly", count: passive.length, keys: passive.map(({ card }) => card.key) })

  const attackers = fieldProfiles.filter(({ profile: p }) => p.attackSkills > 0).length
  const hasBurst = fieldProfiles.some(({ profile: p }) => p.burst >= BURST_EFFICIENCY)
  if (attackers < 2 || !hasBurst) gaps.push({ id: "fewAttack", count: attackers, keys: [] })

  if (!fieldProfiles.some(({ profile: p }) => p.sustain)) gaps.push({ id: "noSustain", count: 0, keys: [] })

  const covered = new Set<Element>()
  for (const card of [...field, ...bench]) roleProfileOf(card.skillIds, card.job).attackElements.forEach((el) => covered.add(el))
  if (covered.size < MIN_ELEMENT_COVER) gaps.push({ id: "narrowElements", count: covered.size, keys: [] })
  return gaps
}

export interface LineupFix {
  gap: LineupGapId
  /** 被换下来的卡（上场里的） */
  outKey: number
  /** 换上去的卡（卡池或替补里的） */
  inKey: number
}

/**
 * 针对一个短板找一次最小的换人：把上场里的一张换成卡池里的一张，换完这个短板消失、别的短板不增加，
 * 在满足这些的换法里取战力损失最小的。找不到返回 null。
 */
export function suggestLineupFix(
  pool: readonly AutoCard[],
  field: readonly AutoCard[],
  bench: readonly AutoCard[],
  gap: LineupGapId,
): LineupFix | null {
  const before = lineupGaps(field, bench)
  if (!before.some((g) => g.id === gap)) return null
  const inTeam = new Set([...field, ...bench].map((card) => card.key))
  // 职业和技能组合相同的卡，体检结果一样，只留战力最高的那张
  const seen = new Set<string>()
  const candidates = [...bench, ...pool.filter((card) => !inTeam.has(card.key))]
    .sort((a, b) => b.power - a.power || a.key - b.key)
    .filter((card) => {
      const sig = `${card.job}|${[...card.skillIds].sort().join(",")}`
      if (seen.has(sig)) return false
      seen.add(sig)
      return true
    })
  let best: { fix: LineupFix; score: number } | null = null
  for (let index = 0; index < field.length; index++) {
    const out = field[index]!
    for (const incoming of candidates) {
      const nextField = replaceAt(field, index, incoming)
      const nextBench = bench.filter((card) => card.key !== incoming.key)
      const after = lineupGaps(nextField, nextBench)
      if (after.some((g) => g.id === gap)) continue
      if (after.length > before.length - 1) continue
      const score = incoming.power - out.power - (after.length - (before.length - 1)) * 1e9 - incoming.key * 1e-9
      if (!best || score > best.score) best = { fix: { gap, outKey: out.key, inKey: incoming.key }, score }
    }
  }
  return best?.fix ?? null
}
