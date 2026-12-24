import { and, eq, inArray, sql } from "drizzle-orm"

import { HERO_ROLL_BP } from "@choke/shared/config"
import { rollHeroSkillRefs, rollSkillRefs, type HeroMode, type HeroStyle } from "@choke/shared/skills"
import { rollSubJob, type SubJob } from "@choke/shared/sub-jobs"
import type { CardSkillRef, Job, Rarity } from "@choke/shared/types"
import type { ChatMessageView } from "@choke/shared/chat"
import { rollHoloEffect } from "@choke/shared/holo"
import { rollTraitId } from "@choke/shared/traits"

import { CARD_TYPES, isHeroId } from "../card-types"
import { db } from "../db/client"
import { cards, packOpenings, packTokens, userCards, userPacks } from "../db/schema"
import { publishMessages, recordPullMessages } from "../chat/pull-feed"
import { MIRROR_RATE, pickMirrorCard } from "../mirror"
import { recordLedger } from "../ledger"
import { recordCardsObtained, recordQuestEvent } from "../quest-events"
import { consumePack, consumePackToken, type PackPoolId } from "../packs/inventory"
import { TxAbort, lockUser, type Tx } from "../tx"
import { PACK_SIZE, PACKS, STARTER_GUARANTEE } from "./packs"
import { RARITY_ORDER, mulberry32, rollRarity, type PoolId } from "./pools"

const rankOf = (rarity: string) => RARITY_ORDER.indexOf(rarity as (typeof RARITY_ORDER)[number])

/**
 * 新手包兜底是否要在这一包生效：调用时这包已经扣过库存，
 * 背包和桌面上都没有剩余新手包 = 这是最后一包；且之前的新手包里没出过 L 及以上。
 */
async function starterGuaranteeDue(userId: string, executor: Tx): Promise<boolean> {
  const pool = STARTER_GUARANTEE.pool
  const [left] = await executor
    .select({ count: userPacks.count })
    .from(userPacks)
    .where(and(eq(userPacks.userId, userId), eq(userPacks.pool, pool)))
  if ((left?.count ?? 0) > 0) return false
  const onDesk = await executor
    .select({ id: packTokens.id })
    .from(packTokens)
    .where(and(eq(packTokens.userId, userId), eq(packTokens.pool, pool)))
    .limit(1)
  if (onDesk.length > 0) return false
  const opened = await executor
    .select({ results: packOpenings.results })
    .from(packOpenings)
    .where(and(eq(packOpenings.userId, userId), eq(packOpenings.pool, pool)))
  const floor = rankOf(STARTER_GUARANTEE.rarity)
  return !opened.some((row) =>
    (row.results as { rarity: string }[]).some((card) => rankOf(card.rarity) >= floor),
  )
}

const idCache = new Map<string, string[]>()
async function idsFor(rarity: string): Promise<string[]> {
  const cached = idCache.get(rarity)
  if (cached) return cached
  // 本体卡 hero-* 与镜像卡 mirror-* 都是账号专属定义，不属于公共卡池
  const rows = await db
    .select({ id: cards.id })
    .from(cards)
    .where(and(eq(cards.rarity, rarity), eq(cards.cardType, CARD_TYPES.pool), eq(cards.hidden, false)))
  const ids = rows.map((row) => row.id)
  idCache.set(rarity, ids)
  return ids
}

export interface DrawnCard {
  cardId: string
  rarity: string
  /** 新手包兜底改出的那一张 */
  guaranteed?: boolean
  /** user_cards 实例 id，用于把这张卡直接拖进卡组 */
  userCardId: number
  uuid: string
  /** 闪卡实例属性 */
  foil: boolean
  /** 闪卡的全息特效 id；非闪卡为 null */
  foilEffect: string | null
  /** 实例序号 / 发出这一张时的累计发行数 */
  serial: number
  pulled: number
  /** 个体值，千分比 970–1030 */
  rollBp: number
  /** 这一张自己掷出的技能 id */
  skillRefs: CardSkillRef[]
  /** 这一张卡的子职业 */
  subJob: SubJob
}

type GrantedCard = {
  userCardId: number
  uuid: string
  serial: number
  rarity: string
  rollBp: number
  skillRefs: CardSkillRef[]
  subJob: SubJob
  trait: string
  foilEffect: string | null
}

type Grant = { cardId: string; foil?: boolean; heroPrefs?: HeroPrefs }

/** 所有新实例都从这里领号；只接受事务，计数和实例写入必须一起提交或回滚。返回顺序和传入顺序一致。 */
export async function grantCards(tx: Tx, userId: string, grants: Grant[]): Promise<GrantedCard[]> {
  if (grants.length === 0) return []
  const amounts = new Map<string, number>()
  for (const { cardId } of grants) amounts.set(cardId, (amounts.get(cardId) ?? 0) + 1)
  const ids = [...amounts.keys()]
  await lockCardDefinitions(tx, ids)
  for (const { cardId, heroPrefs } of grants) {
    if (heroPrefs) await tx.update(cards).set({ job: heroPrefs.job }).where(eq(cards.id, cardId))
  }
  const increment = sql`case ${cards.id} ${sql.join(
    [...amounts].map(([id, amount]) => sql`when ${id} then ${amount}::int`),
    sql` `,
  )} end`
  const counted = await tx
    .update(cards)
    .set({ pulled: sql`${cards.pulled} + ${increment}` })
    .where(inArray(cards.id, ids))
    .returning({ id: cards.id, pulled: cards.pulled, job: cards.job, rarity: cards.rarity })
  const definitions = new Map(counted.map((row) => [row.id, { ...row, next: row.pulled - amounts.get(row.id)! }]))

  const rows = grants.map(({ cardId, foil, heroPrefs }) => {
    const definition = definitions.get(cardId)
    if (!definition) throw new Error(`卡不存在：${cardId}`)
    definition.next += 1
    // 个体值：本体卡固定 105%（1050），普通卡 970–1030（±3%）随机
    const rollBp = isHeroId(cardId) ? HERO_ROLL_BP : 970 + Math.floor(Math.random() * 61)
    // 特质：从词条库里掷一个，掷出来就固定在这个实例上，之后不能重洗
    const trait = rollTraitId(Math.random)
    // 子职业：从所属大职业下均匀掷一个，并记入该卡已解锁列表
    const subJob = rollSubJob(definition.job as Job, Math.random)
    // 闪卡再掷一种全息特效，同样固定在实例上
    const foilEffect = foil ? rollHoloEffect(Math.random) : null
    // 技能同样每张卡各掷各的，同名卡互不相同；掷出来就固定在这个实例上
    // 本体卡走问卷选的大职业 + 风格 + 倾向；其他卡按稀有度
    const skillRarity = isHeroId(cardId) ? "Prismatic" : (definition.rarity as Rarity)
    const skillRefs = heroPrefs
      ? rollHeroSkillRefs(heroPrefs.job, heroPrefs.style, heroPrefs.mode, Math.random)
      : rollSkillRefs(definition.job as Job, skillRarity, Math.random)
    return {
      values: { userId, cardId, foil, serial: definition.next, rollBp, skillRefs, subJob, unlockedSubJobs: [subJob], trait, foilEffect },
      rarity: definition.rarity,
    }
  })

  const inserted = await tx
    .insert(userCards)
    .values(rows.map((row) => row.values))
    .returning({ id: userCards.id, uuid: userCards.uuid, cardId: userCards.cardId, serial: userCards.serial })
  // RETURNING 不保证顺序，用卡号 + 发行号对回去
  const byKey = new Map(inserted.map((row) => [`${row.cardId}:${row.serial}`, row]))
  await recordCardsObtained(tx, userId, rows.map((row) => row.rarity))
  return rows.map(({ values, rarity }) => {
    const row = byKey.get(`${values.cardId}:${values.serial}`)
    if (!row) throw new Error("卡实例写入失败")
    const { serial, rollBp, skillRefs, subJob, trait, foilEffect } = values
    return { userCardId: row.id, uuid: row.uuid, serial, rarity, rollBp, skillRefs, subJob, trait, foilEffect }
  })
}

export async function grantCard(tx: Tx, values: Grant & { userId: string }): Promise<GrantedCard> {
  const [granted] = await grantCards(tx, values.userId, [values])
  return granted!
}

/** 本体卡问卷的答案：大职业、打法风格、主动/被动倾向 */
export interface HeroPrefs {
  job: Job
  style: HeroStyle
  mode: HeroMode
}

/**
 * 发本体卡并写流水；领取神秘卡包换来的那次，把扣掉的卡包也记进去。
 * 传入 tx 就在调用方的事务里做（扣神秘包和发卡必须一起提交），不传则自己开事务。
 */
export async function grantHeroCard(userId: string, cardId: string, spentPack?: string, outer?: Tx, heroPrefs?: HeroPrefs) {
  const run = async (tx: Tx) => {
    const granted = await grantCard(tx, { userId, cardId, heroPrefs })
    await recordLedger(
      tx,
      userId,
      [
        ...(spentPack ? [{ kind: "pack" as const, ref: spentPack, delta: -1 }] : []),
        { kind: "card", ref: cardId, delta: 1, userCardId: granted.userCardId },
      ],
      { source: "hero-claim" },
    )
    return granted
  }
  return outer ? run(outer) : db.transaction(run)
}

/** 这一包从哪扣：背包库存，或者桌面上拿出来的那个卡包（token） */
export type PackSpend = { kind: "inventory" } | { kind: "token"; token: string }

type Draw = Pick<DrawnCard, "cardId" | "rarity" | "foil" | "guaranteed">

/** 领号会写 cards.pulled。整笔事务按数据库的同一顺序加锁，实际发卡仍按抽取顺序。 */
export async function lockCardDefinitions(tx: Tx, ids: string[]) {
  const unique = [...new Set(ids)]
  if (unique.length < 2) return
  await tx.select({ id: cards.id }).from(cards).where(inArray(cards.id, unique)).orderBy(cards.id).for("no key update")
}

/** 单开和连开先抽完整批，再一次性写库，事务里的语句数不随包数线性增长。 */
async function openPacks(userId: string, pool: PoolId, count: number, packCount: number, spend: PackSpend) {
  const pools = new Map<string, string[]>()
  for (const rarity of RARITY_ORDER) pools.set(rarity, await idsFor(rarity))
  const floor = rankOf(STARTER_GUARANTEE.rarity)

  const announced: ChatMessageView[] = []
  const batch = await db.transaction(async (tx) => {
    await lockUser(tx, userId)
    if (spend.kind === "token") {
      if (!(await consumePackToken(userId, spend.token, pool as PackPoolId, tx))) {
        throw new TxAbort(400, "invalid_token", "这个桌面卡包已经失效")
      }
    } else if (!(await consumePack(userId, pool as PackPoolId, tx, packCount))) {
      throw new TxAbort(400, "no_packs", "背包里没有这个卡包")
    }

    const plans = []
    // 本批的开包历史尚未写入，前几包若已出高稀有度，最后一包不能再触发兜底。
    let hasHigh = false
    for (let pack = 0; pack < packCount; pack += 1) {
      // 只有整批的最后一包可能是背包里最后一个新手包
      const guarantee =
        pool === STARTER_GUARANTEE.pool && pack === packCount - 1 && !hasHigh && (await starterGuaranteeDue(userId, tx))
      const seed = Math.floor(Math.random() * 2 ** 32)
      const random = mulberry32(seed)
      const draws: Draw[] = []
      for (let i = 0; i < count; i += 1) {
        let rarity = rollRarity(pool, random)
        const guaranteed = guarantee && !hasHigh && i === count - 1 && rankOf(rarity) < floor
        if (guaranteed) rarity = STARTER_GUARANTEE.rarity
        if (rankOf(rarity) >= floor) hasHigh = true
        const ids = pools.get(rarity) ?? []
        if (ids.length === 0) throw new Error(`卡池里没有 ${rarity} 档的卡，先导入卡定义`)
        const cardId = ids[Math.floor(random() * ids.length)]!
        const foil = random() < PACKS[pool].foilRate
        draws.push({ cardId, rarity, foil, ...(guaranteed ? { guaranteed } : {}) })
      }

      // 镜像卡使用独立随机流，不计入主包兜底。
      const mirrorRandom = mulberry32((seed ^ 0x9e3779b9) >>> 0)
      const mirror = pool !== "bulk" && mirrorRandom() < MIRROR_RATE ? await pickMirrorCard(pool, mirrorRandom, tx) : null
      plans.push({ seed, draws, mirror })
    }

    const all: Draw[] = plans.flatMap(({ draws, mirror }) =>
      mirror ? [...draws, { cardId: mirror.id, rarity: mirror.rarity, foil: false }] : draws,
    )
    const granted = await grantCards(tx, userId, all)
    const issued: DrawnCard[] = all.map((draw, i) => {
      const { userCardId, uuid, serial, rollBp, skillRefs, subJob, foilEffect } = granted[i]!
      return { ...draw, userCardId, uuid, serial, pulled: serial, rollBp, skillRefs, subJob, foilEffect }
    })

    let next = 0
    const opens = plans.map(({ seed, draws, mirror }) => {
      const results = issued.slice(next, (next += draws.length))
      const bonus = mirror ? issued[next++]! : null
      return { seed, results, bonus }
    })

    await tx.insert(packOpenings).values(
      opens.map(({ seed, results }) => ({
        userId,
        pool,
        count,
        seed: String(seed),
        results: results.map(card => ({ ...card, uuid: undefined })),
        pityBefore: 0,
        pityAfter: 0,
      })),
    )
    await recordLedger(
      tx,
      userId,
      opens.flatMap(({ results, bonus }) => [
        { kind: "pack" as const, ref: pool, delta: -1 },
        ...[...results, ...(bonus ? [bonus] : [])].map((card) => ({
          kind: "card" as const,
          ref: card.cardId,
          delta: 1,
          userCardId: card.userCardId,
        })),
      ]),
      { source: "pack-open", sourceRef: pool },
    )
    await recordQuestEvent(tx, userId, "pack-open", { amount: packCount })
    announced.push(...(await recordPullMessages(tx, userId, issued)))
    return opens
  })
  // 播报与发卡在同一事务，整批提交后才推送。
  publishMessages(announced)
  return batch
}

export async function openPack(
  userId: string,
  pool: PoolId,
  count = PACK_SIZE,
  spend: PackSpend = { kind: "inventory" },
) {
  const [opened] = await openPacks(userId, pool, count, 1, spend)
  return opened!
}

export function openPackBatch(userId: string, pool: PoolId, packCount: number) {
  return openPacks(userId, pool, PACK_SIZE, packCount, { kind: "inventory" })
}

export function invalidateCardCache() {
  idCache.clear()
}
