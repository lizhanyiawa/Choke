import { and, asc, eq, gte, inArray, sql } from "drizzle-orm"

import {
  MAX_ACTIONS_PER_BATTLE,
  replayBattle,
  type BattleAction,
  type ReplayInput,
} from "@choke/shared/battle/actions"
import { resolveEncounter } from "@choke/shared/battle/content"
import type { BattleInputCard } from "@choke/shared/battle/engine"
import { evaluateStars } from "@choke/shared/battle/stars"
import { faceFromDef, type CardDef } from "@choke/shared/card-def"
import {
  allocationError,
  apMaxOf,
  firstDisallowedCard,
  MAX_SLOTS,
  swapUnlockTurnOf,
  type ExpeditionAllocation,
} from "@choke/shared/expedition-points"
import {
  availableNext,
  countMapFights,
  isFightNode,
  isTerminal,
  mapFeature,
  maxMapStars,
  unsupportedNode,
  type MapDef,
  type MapNode,
  type Reward,
} from "@choke/shared/expedition/content"
import {
  clampThreat,
  difficultyOf,
  difficultyStatus,
  objectiveMet,
  objectiveText,
  scaleEncounter,
} from "@choke/shared/expedition/difficulty"
import { dailyMapSeed, materializeMap } from "@choke/shared/expedition/generator"
import { isRewardEmpty, mapStarTier, mergeRewards, rollRewardTable } from "@choke/shared/expedition/loot"
import { MOD_SYSTEM_ENABLED } from "@choke/shared/feature-flags"
import { rollChipDrafts } from "@choke/shared/mod-chips/roll"
import { grantModChips, loadEquippedChips } from "../mod-chips/service"
import type {
  ExpeditionBattleView,
  ExpeditionEnd,
  ExpeditionNodePreview,
  ExpeditionPoolCard,
  ExpeditionSettlement,
  ExpeditionSnapshotMeta,
  ExpeditionView,
  ObjectiveResult,
} from "@choke/shared/expedition/view"
import { isHeroCardId } from "@choke/shared/progression"
import { isAttachmentEmpty } from "@choke/shared/mail"
import { lockMessage, lockReason } from "@choke/shared/unlocks"
import { randomSeed } from "@choke/shared/rng"
import { resolveEffectiveTrait } from "@choke/shared/traits"
import { nextReset } from "@choke/shared/reset"
import { loadResonanceTotalBp } from "../resonance"
import { ELEMENTS, type Element, type Job, type Rarity } from "@choke/shared/types"

import { IS_PRODUCTION } from "../auth/env"
import { CARD_TYPES } from "../card-types"
import { BATTLE_CONTENT, CONTENT_VERSION, WORLD_CONTENT } from "../content"
import { db } from "../db/client"
import {
  bestiary,
  cards,
  battleAttempts,
  expeditionBattles,
  expeditionNodeStars,
  expeditions,
  mapClears,
  userCards,
  users,
  type ExpeditionSnapshotRecord,
} from "../db/schema"
import { recordQuestEvent } from "../quest-events"
import { sendMail } from "../mail"
import { addCardExperience, addExpPool } from "../card-exp"
import { addPlayerExperience } from "../player-exp"
import { grantAttachment } from "../rewards"
import { TxAbort, lockUser, type Tx } from "../tx"
import { assertFeature, loadUnlockContext } from "../unlocks"
import { listedUserCardIds } from "./locks"

type Exec = Tx | typeof db
type ExpRow = typeof expeditions.$inferSelect
type BattleRow = typeof expeditionBattles.$inferSelect

/** 一个出征最长保留 24 小时；日常图在每天 4:00、周常图在周一 4:00 换图时更早结束 */
export const EXPEDITION_TTL_MS = 24 * 60 * 60 * 1000

const OPEN = ["active", "suspended"] as const

// ---------- 小工具 ----------

/** 出征从 now 开始，最晚什么时候结束：24 小时和换图时间，先到者为准 */
export function expiryOf(map: MapDef, now: number): number {
  const limit = now + EXPEDITION_TTL_MS
  if (map.kind === "daily") return Math.min(limit, nextReset("daily", now))
  if (map.kind === "weekly") return Math.min(limit, nextReset("weekly", now))
  return limit
}

function rewardTable(id: string | undefined) {
  return id ? WORLD_CONTENT.rewards[id] : undefined
}

/** 掉落表里固定部分的数量预览（不含随机和星级加成） */
function rewardPreviewOf(id: string | undefined): ExpeditionNodePreview["rewardPreview"] {
  const fixed = rewardTable(id)?.fixed
  if (!fixed) return undefined
  const shards = (fixed.items ?? []).filter((item) => item.itemId.startsWith("shard-")).reduce((sum, item) => sum + item.count, 0)
  const out: NonNullable<ExpeditionNodePreview["rewardPreview"]> = {}
  if (fixed.coins) out.coins = fixed.coins
  if (fixed.cardExp) out.cardExp = fixed.cardExp
  if (fixed.expPool) out.expPool = fixed.expPool
  if (shards > 0) out.shards = shards
  return Object.keys(out).length > 0 ? out : undefined
}

/** 这条出征当前档位的掉落倍率 */
function lootMultOf(exp: Pick<ExpRow, "map" | "threat">): number {
  return difficultyStatus(exp.map, exp.threat).lootMult
}

/** 事件选项扣血最多扣到剩这么多（不会直接打死），已经更低的不再扣 */
const EVENT_HP_FLOOR = 0.05

async function loadOpen(exec: Exec, userId: string, lock = false): Promise<ExpRow | null> {
  const query = exec
    .select()
    .from(expeditions)
    .where(and(eq(expeditions.userId, userId), inArray(expeditions.status, [...OPEN])))
    .limit(1)
  const [row] = lock ? await query.for("update") : await query
  return row ?? null
}

type BattleResult = Pick<BattleRow, "nodeId" | "status" | "stars">

/** 只取算星数和节点去重要用的列，操作记录和阵容很大 */
async function loadBattleResults(exec: Exec, expeditionId: number): Promise<BattleResult[]> {
  return exec
    .select({ nodeId: expeditionBattles.nodeId, status: expeditionBattles.status, stars: expeditionBattles.stars })
    .from(expeditionBattles)
    .where(eq(expeditionBattles.expeditionId, expeditionId))
    .orderBy(asc(expeditionBattles.id))
}

async function findBattle(exec: Exec, expeditionId: number, nodeId: string): Promise<BattleRow | undefined> {
  const [battle] = await exec
    .select()
    .from(expeditionBattles)
    .where(and(eq(expeditionBattles.expeditionId, expeditionId), eq(expeditionBattles.nodeId, nodeId)))
    .limit(1)
  return battle
}

function totalStars(battles: BattleResult[]): number {
  return battles.reduce((sum, battle) => sum + (battle.status === "won" ? (battle.stars ?? 0) : 0), 0)
}

function atEnd(exp: Pick<ExpRow, "map" | "position" | "nodeDone">): boolean {
  return exp.nodeDone && isTerminal(exp.map, exp.position)
}

function battleView(row: BattleRow, loot: Reward): ExpeditionBattleView {
  return {
    nodeId: row.nodeId,
    status: row.status,
    encounter: row.encounter,
    seed: row.seed,
    apMax: row.apMax,
    hpRatioStart: row.hpRatioStart,
    lineup: row.lineup,
    bench: row.bench,
    actions: row.actions,
    retries: row.retries,
    stars: row.stars,
    loot,
  }
}

const NODE_TITLE: Record<MapNode["type"], string> = {
  battle: "战斗",
  boss: "首领",
  story: "剧情",
  treasure: "宝箱",
  rest: "休息",
  branch: "分叉",
  event: "事件",
  slot: "槽位",
  empty: "空地",
}

function nodePreview(nodeId: string, node: MapNode): ExpeditionNodePreview {
  const preview: ExpeditionNodePreview = {
    nodeId,
    title: node.title ?? NODE_TITLE[node.type],
    type: node.type,
    hint: node.hint ?? (node.type === "branch" ? node.prompt : undefined),
    threat: node.threat,
  }
  if (node.lane) preview.lane = node.lane
  if ("rewards" in node) {
    const rewardPreview = rewardPreviewOf(node.rewards)
    if (rewardPreview) preview.rewardPreview = rewardPreview
  }
  if (isFightNode(node)) {
    const encounter = BATTLE_CONTENT.encounters[node.encounter]
    const enemy = encounter && BATTLE_CONTENT.enemies[encounter.enemy]
    if (encounter && enemy) {
      preview.encounter = {
        name: enemy.name,
        title: enemy.title,
        tier: enemy.tier,
        element: enemy.element,
        weaknesses: enemy.weaknesses,
        hp: enemy.stats.hp,
        summary: encounter.summary,
      }
    }
    preview.rewardHint = node.rewards ? "战斗胜利后确定掉落。" : "战斗奖励将在胜利后结算。"
  } else if (node.type === "treasure") {
    preview.rewardHint = "进入宝箱格时确定掉落。"
  } else if (node.type === "rest") {
    preview.hint ??= "抵达后恢复队伍血量。"
  } else if (node.type === "story") {
    const def = WORLD_CONTENT.stories[node.story]
    if (def) {
      preview.title = node.title ?? def.title
      preview.story = { nodeId, title: def.title, lines: def.lines }
    }
  } else if (node.type === "event") {
    const def = WORLD_CONTENT.events[node.event]
    if (def) {
      preview.title = node.title ?? def.title
      preview.event = { nodeId, title: def.title, text: def.text, options: def.options }
    }
  }

  return preview
}

/** 玩家现在看得见详情的格子：当前格、前方一步、身后一步。更远的不下发，免得从接口里提前看到 */
function previewWindow(nodes: Record<string, MapNode>, position: string): Set<string> {
  const visible = new Set<string>([position])
  for (const next of nodes[position]?.next ?? []) visible.add(next)
  for (const [nodeId, node] of Object.entries(nodes)) {
    if (node.next.includes(position)) visible.add(nodeId)
  }
  return visible
}

function snapshotMetaOf(exp: ExpRow): ExpeditionSnapshotMeta[] {
  return [...(exp.snapshots ?? [])]
    .sort((a, b) => a.slot - b.slot)
    .map((snap) => {
      const node = exp.map.nodes[snap.position]
      return {
        slot: snap.slot,
        nodeId: snap.position,
        nodeTitle: node?.title ?? snap.position,
        hpRatio: snap.hpRatio,
        stars: snap.battles.reduce((sum, b) => sum + (b.stars ?? 0), 0),
        savedAt: snap.savedAt,
      }
    })
}

async function isRepeatMainClear(tx: Tx, userId: string, mapId: string, kind: MapDef["kind"]): Promise<boolean> {
  if (kind !== "main") return false
  const [row] = await tx
    .select({ clears: mapClears.clears })
    .from(mapClears)
    .where(and(eq(mapClears.userId, userId), eq(mapClears.mapId, mapId)))
    .limit(1)
  return (row?.clears ?? 0) > 0
}

async function nodeRewardProgress(
  tx: Tx,
  userId: string,
  mapId: string,
  nodeId: string,
  clearedBefore: boolean,
): Promise<{ claimedStarMask: number; prevLootMult: number }> {
  const [row] = await tx
    .select({
      claimedMask: expeditionNodeStars.claimedMask,
      bestLootMult: expeditionNodeStars.bestLootMult,
    })
    .from(expeditionNodeStars)
    .where(
      and(
        eq(expeditionNodeStars.userId, userId),
        eq(expeditionNodeStars.mapId, mapId),
        eq(expeditionNodeStars.nodeId, nodeId),
      ),
    )
    .limit(1)
  const claimedStarMask = row?.claimedMask ?? 0
  const rawMult = row?.bestLootMult ?? 0
  // 兼容老账号：此前已通关过该主线图但尚未记录节点 bestLootMult 的，按至少 1x 领过兜底
  const prevLootMult = rawMult > 0 ? rawMult : claimedStarMask > 0 || clearedBefore ? 1 : 0
  return { claimedStarMask, prevLootMult }
}

async function buildView(exec: Exec, exp: ExpRow): Promise<ExpeditionView> {
  const battles = await loadBattleResults(exec, exp.id)
  const node = exp.map.nodes[exp.position]
  const current = node && isFightNode(node) ? await findBattle(exec, exp.id, exp.position) : undefined

  const nodePreviews: ExpeditionView["nodePreviews"] = {}
  for (const nodeId of previewWindow(exp.map.nodes, exp.position)) {
    const mapNode = exp.map.nodes[nodeId]
    if (mapNode) nodePreviews[nodeId] = nodePreview(nodeId, mapNode)
  }
  const currentPreview = nodePreviews[exp.position]
  const favorableElements = summarizeMapMeta(exp.map).weaknesses

  return {
    id: exp.id,
    status: exp.status,
    mapId: exp.mapId,
    map: exp.map,
    nodePreviews,
    seed: exp.seed,
    allocation: exp.allocation,
    pool: exp.pool,
    position: exp.position,
    nodeDone: exp.nodeDone,
    availableNext: exp.nodeDone ? availableNext(exp.map, exp.position, exp.flags) : [],
    atEnd: atEnd(exp),
    flags: exp.flags,
    hpRatio: exp.hpRatio,
    pending: mergeRewards(...exp.drops.map((drop) => drop.reward)),
    stars: totalStars(battles),
    maxStars: maxMapStars(exp.map),
    startedAt: exp.startedAt.toISOString(),
    expiresAt: exp.expiresAt.toISOString(),
    battle: current ? battleView(current, mergeRewards(...exp.drops.filter((drop) => drop.node === current.nodeId).map((drop) => drop.reward))) : null,
    story: exp.nodeDone ? null : (currentPreview?.story ?? null),
    event: exp.nodeDone ? null : (currentPreview?.event ?? null),
    difficulty: difficultyStatus(exp.map, exp.threat),
    ...(favorableElements.length > 0 ? { favorableElements } : {}),
    snapshots: snapshotMetaOf(exp),
    settlement: exp.settlement ?? null,
  }
}

async function viewById(exec: Exec, id: number): Promise<ExpeditionView> {
  const [row] = await exec.select().from(expeditions).where(eq(expeditions.id, id)).limit(1)
  if (!row) throw new TxAbort(404, "no_expedition", "找不到这次出征，请刷新后重试")
  return buildView(exec, row)
}

/** 锁住用户和他的未结束出征；没有就报错。调用方已经开好了事务 */
async function requireOpen(tx: Tx, userId: string, now: number): Promise<ExpRow> {
  await lockUser(tx, userId)
  const exp = await loadOpen(tx, userId, true)
  if (!exp) throw new TxAbort(404, "no_expedition", "你现在没有进行中的出征")
  if (exp.expiresAt.getTime() <= now) {
    throw new TxAbort(410, "expedition_expired", "这次出征已经到期，请刷新后查看结算邮件")
  }
  return exp
}

function requireActive(exp: ExpRow) {
  if (exp.status === "suspended") throw new TxAbort(409, "suspended", "出征已保存并退出，请先继续出征")
}

// ---------- 开始出征 ----------

export interface StartInput {
  mapId: string
  cardIds: number[]
  allocation: ExpeditionAllocation
}

function cardDefOf(row: typeof cards.$inferSelect): CardDef {
  return {
    id: row.id,
    osuId: row.osuId,
    name: row.name,
    rarity: row.rarity as Rarity,
    job: row.job as Job,
    no: row.no,
    total: row.total,
    country: row.country ?? undefined,
    globalRank: row.globalRank,
    pp: row.pp == null ? null : Number(row.pp),
    profileUrl: row.profileUrl ?? undefined,
    art: row.art ?? undefined,
    banner: row.banner ?? undefined,
    version: row.version,
  }
}

export async function startExpedition(userId: string, input: StartInput, now = Date.now()): Promise<ExpeditionView> {
  await expireDue(userId, now)

  const rawMap = WORLD_CONTENT.maps[input.mapId]
  // 测试图在生产环境当作不存在
  if (!rawMap || (rawMap.dev && IS_PRODUCTION)) throw new TxAbort(404, "unknown_map", "没有这张地图")
  const feature = mapFeature(rawMap)
  if (feature) await assertFeature(userId, feature)

  return db.transaction(async (tx) => {
    await lockUser(tx, userId)
    if (await loadOpen(tx, userId, true)) {
      throw new TxAbort(409, "expedition_open", "你已经有一个未结束的出征，先继续或结算它")
    }

    const [user] = await tx
      .select({
        level: users.playerLevel,
      })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1)
    if (!user) throw new TxAbort(404, "not_found", "用户不存在")

    if (rawMap.after) {
      const [prev] = await tx
        .select({ clears: mapClears.clears })
        .from(mapClears)
        .where(and(eq(mapClears.userId, userId), eq(mapClears.mapId, rawMap.after)))
        .limit(1)
      if (!prev || prev.clears <= 0) {
        const name = WORLD_CONTENT.maps[rawMap.after]?.name ?? rawMap.after
        throw new TxAbort(409, "map_locked", `先通关《${name}》才能开始这张图`)
      }
    }

    const problem = allocationError(input.allocation, user.level)
    if (problem) throw new TxAbort(400, "bad_allocation", problem)
    const { allocation } = input
    const maxSlots = rawMap.maxSlots ?? MAX_SLOTS
    if (allocation.slots > maxSlots) {
      throw new TxAbort(400, "bad_allocation", `这张图最多上场 ${maxSlots} 张，当前分配了 ${allocation.slots} 张`)
    }

    const ids = input.cardIds
    if (ids.length < allocation.slots || ids.length > rawMap.deckSize) {
      throw new TxAbort(
        400,
        "bad_pool",
        ids.length < allocation.slots
          ? `至少需要带满 ${allocation.slots} 张首发卡，你选了 ${ids.length} 张`
          : `这张地图最多只能带 ${rawMap.deckSize} 张卡，你选了 ${ids.length} 张`,
      )
    }
    if (new Set(ids).size !== ids.length) throw new TxAbort(400, "bad_pool", "同一张卡不能选两次")
    if (allocation.slots > rawMap.deckSize) {
      throw new TxAbort(400, "bad_allocation", `这张地图一共只带 ${rawMap.deckSize} 张卡，卡槽数不能超过它`)
    }

    const rows = await tx
      .select({ card: cards, owned: userCards })
      .from(userCards)
      .innerJoin(cards, eq(cards.id, userCards.cardId))
      .where(and(eq(userCards.userId, userId), inArray(userCards.id, ids)))
    if (rows.length !== ids.length) throw new TxAbort(400, "bad_pool", "有卡不在你的卡册里")

    const byId = new Map(rows.map((row) => [row.owned.id, row]))
    // 未首通且章节配置了等级同步上限时，仅在进场快照里压低计算等级，不改动玩家卡库真实等级
    let levelSyncCap: number | null = null
    if (rawMap.levelSyncCap !== undefined) {
      const [cleared] = await tx
        .select({ clears: mapClears.clears })
        .from(mapClears)
        .where(and(eq(mapClears.userId, userId), eq(mapClears.mapId, input.mapId)))
        .limit(1)
      if (!cleared || cleared.clears <= 0) {
        levelSyncCap = rawMap.levelSyncCap
      }
    }
    // 出征时把装备的芯片一起冻结进快照，途中换芯片不影响这次远征的战报
    const chipsByCard = await loadEquippedChips(tx, ids)
    const hasHero = rows.some((r) => r.card.cardType === CARD_TYPES.hero || isHeroCardId(r.card.id))
    const heroResonanceBp = hasHero ? await loadResonanceTotalBp(tx, userId) : undefined
    const pool: ExpeditionPoolCard[] = ids.map((userCardId) => {
      const { card, owned } = byId.get(userCardId)!
      const chips = chipsByCard.get(userCardId) ?? []
      const trait = resolveEffectiveTrait(card, owned)
      const isHero = card.cardType === CARD_TYPES.hero || isHeroCardId(card.id)
      const effectiveLevel = levelSyncCap !== null ? Math.min(owned.level, levelSyncCap) : owned.level
      return {
        userCardId,
        exp: owned.exp,
        chips,
        face: faceFromDef(cardDefOf(card), {
          level: effectiveLevel,
          constellation: owned.constellation,
          subJob: owned.subJob,
          foil: owned.foil,
          foilEffect: owned.foilEffect,
          rollBp: owned.rollBp,
          resonance: isHero ? heroResonanceBp : undefined,
          trait: trait.traitId,
          traitVerified: trait.isVerified,
          serial: owned.serial,
          pulled: card.pulled,
          skillRefs: owned.skillRefs,
          chips,
        }),
      }
    })

    const blocked = firstDisallowedCard(allocation, pool.map((entry) => entry.face))
    if (blocked >= 0) {
      const face = pool[blocked]!.face
      throw new TxAbort(400, "rarity_locked", `${face.name}（${face.rarity}）超出了你分配的稀有度权限`)
    }
    const listed = await listedUserCardIds(tx, ids)
    if (listed.size > 0) throw new TxAbort(400, "card_listed", "有卡正在市场里挂着，先下架再出征")

    // 日常地图的种子按「玩家 + 地图 + 当天（北京时间 4:00 周期）」固定，放弃重进不换图；当天已通关后再打则推进序号
    let seed: string
    if (rawMap.kind === "daily") {
      const cycleStart = nextReset("daily", now) - EXPEDITION_TTL_MS
      const clearedToday = await tx
        .select({ id: expeditions.id })
        .from(expeditions)
        .where(
          and(
            eq(expeditions.userId, userId),
            eq(expeditions.mapId, input.mapId),
            eq(expeditions.endReason, "cleared"),
            gte(expeditions.startedAt, new Date(cycleStart)),
          ),
        )
      seed = dailyMapSeed(userId, input.mapId, now, clearedToday.length)
    } else {
      seed = randomSeed()
    }
    const map = materializeMap(rawMap, seed)
    const unsupported = unsupportedNode(map)
    if (unsupported) throw new TxAbort(400, "map_unavailable", `这张地图暂时不能出征：${unsupported}`)

    const [created] = await tx
      .insert(expeditions)
      .values({
        userId,
        mapId: input.mapId,
        seed,
        contentVersion: CONTENT_VERSION,
        map,
        pool,
        allocation,
        position: map.start,
        threat: difficultyOf(map).startThreat,
        startedAt: new Date(now),
        expiresAt: new Date(expiryOf(map, now)),
        updatedAt: new Date(now),
      })
      .returning()
    await enterNode(tx, created!, map.start)
    return viewById(tx, created!.id)
  })
}

// ---------- 节点 ----------

/**
 * 走进一个节点：先结算这个格子的威胁加减（档位随之变），再按新档位处理——
 * 战斗节点存遭遇快照（敌人血量按档位放大，之后重放和重试都用这份），宝箱当场掷好，休息回满血。
 */
async function enterNode(tx: Tx, exp: ExpRow, nodeId: string): Promise<void> {
  const node = exp.map.nodes[nodeId]!
  const threat = clampThreat(exp.threat + (node.threat ?? 0))
  const status = difficultyStatus(exp.map, threat)
  const set: Partial<typeof expeditions.$inferInsert> = { position: nodeId, nodeDone: false, threat, updatedAt: new Date() }

  switch (node.type) {
    case "battle":
    case "boss": {
      const encounter = resolveEncounter(BATTLE_CONTENT, node.encounter)
      if (!encounter) throw new TxAbort(500, "content_missing", `遭遇 ${node.encounter} 不存在`)
      const soloMirror = Boolean(node.soloMirror)
      const heroEntry = soloMirror ? exp.pool.find((entry) => entry.face.isHero || isHeroCardId(entry.face.id)) : undefined
      if (soloMirror && !heroEntry) {
        throw new TxAbort(400, "solo_mirror_requires_hero", "该独奏决斗分支需要出征队伍中包含本体卡")
      }
      await tx
        .insert(expeditionBattles)
        .values({
          expeditionId: exp.id,
          nodeId,
          encounter: scaleEncounter(encounter, status),
          seed: `${exp.seed}/battle-${nodeId}`,
          apMax: apMaxOf(exp.allocation),
          hpRatioStart: exp.hpRatio,
          ...(heroEntry ? { lineup: [heroEntry.userCardId], bench: [], status: "fighting" as const } : {}),
        })
        // 同一节点已经开过战斗（重试 / 重复请求）就复用旧快照，别把操作记录覆盖掉
        .onConflictDoNothing()
      break
    }
    case "story":
      if (!WORLD_CONTENT.stories[node.story]) set.nodeDone = true
      break
    case "event":
      if (!WORLD_CONTENT.events[node.event]) set.nodeDone = true
      break
    case "treasure": {
      const table = rewardTable(node.rewards)
      if (table) {
        const repeatMainRun = await isRepeatMainClear(tx, exp.userId, exp.mapId, exp.map.kind)
        const prevLootMult =
          exp.map.kind === "main"
            ? (await nodeRewardProgress(tx, exp.userId, exp.mapId, nodeId, repeatMainRun)).prevLootMult
            : 0
        const reward = rollRewardTable(table, {
          seed: exp.seed,
          stream: `treasure-${nodeId}`,
          lootMult: status.lootMult,
          prevLootMult,
          repeatMainRun,
        })
        if (!isRewardEmpty(reward)) set.drops = [...exp.drops, { node: nodeId, reward, lootMult: status.lootMult }]
      }
      set.nodeDone = true
      break
    }
    case "rest":
      set.hpRatio = 1
      set.nodeDone = true
      break
    case "branch":
    case "empty":
      set.nodeDone = true
      break
    default:
      throw new TxAbort(400, "map_unavailable", `节点 ${nodeId} 的类型还不能执行`)
  }
  await tx.update(expeditions).set(set).where(eq(expeditions.id, exp.id))
}

export async function moveTo(userId: string, to: string, now = Date.now()): Promise<ExpeditionView> {
  await expireDue(userId, now)
  return db.transaction(async (tx) => {
    const exp = await requireOpen(tx, userId, now)
    requireActive(exp)
    if (!exp.nodeDone) throw new TxAbort(400, "node_unfinished", "这个节点还没处理完，不能往下走")
    if (!availableNext(exp.map, exp.position, exp.flags).includes(to)) {
      throw new TxAbort(400, "bad_move", "从这里走不到那个节点")
    }
    await enterNode(tx, exp, to)
    return viewById(tx, exp.id)
  })
}

export async function playStory(userId: string, choices: number[], now = Date.now()): Promise<ExpeditionView> {
  await expireDue(userId, now)
  return db.transaction(async (tx) => {
    const exp = await requireOpen(tx, userId, now)
    requireActive(exp)
    const node = exp.map.nodes[exp.position]
    if (node?.type !== "story" || exp.nodeDone) throw new TxAbort(400, "no_story", "现在没有要看的剧情")
    const story = WORLD_CONTENT.stories[node.story]

    const flags = new Set(exp.flags)
    const menus = (story?.lines ?? []).flatMap((line) => ("choice" in line ? [line.choice] : []))
    if (choices.length !== menus.length) {
      throw new TxAbort(400, "bad_choices", `这段剧情有 ${menus.length} 个选项，你提交了 ${choices.length} 个`)
    }
    for (const [i, menu] of menus.entries()) {
      const picked = menu[choices[i]!]
      if (!picked) throw new TxAbort(400, "bad_choices", "选项不存在")
      picked.set.forEach((flag) => flags.add(flag))
    }
    await tx
      .update(expeditions)
      .set({ flags: [...flags], nodeDone: true, updatedAt: new Date() })
      .where(eq(expeditions.id, exp.id))
    return viewById(tx, exp.id)
  })
}

// ---------- 战斗 ----------

/** 事件：玩家选一个选项，服务端只执行白名单里的四种效果（威胁、扣血比例、奖励、标记） */
export async function playEvent(userId: string, choice: number, now = Date.now()): Promise<ExpeditionView> {
  await expireDue(userId, now)
  return db.transaction(async (tx) => {
    const exp = await requireOpen(tx, userId, now)
    requireActive(exp)
    const node = exp.map.nodes[exp.position]
    if (node?.type !== "event" || exp.nodeDone) throw new TxAbort(400, "no_event", "现在没有要处理的事件")
    const option = WORLD_CONTENT.events[node.event]?.options[choice]
    if (!option) throw new TxAbort(400, "bad_choice", "选项不存在")

    const set: Partial<typeof expeditions.$inferInsert> = { nodeDone: true, updatedAt: new Date() }
    if (option.threat) set.threat = clampThreat(exp.threat + option.threat)
    let nextHp = exp.hpRatio
    if (option.hpLossPct) {
      nextHp = Math.min(nextHp, Math.max(EVENT_HP_FLOOR, nextHp - option.hpLossPct))
    }
    if (option.hpHealPct) {
      nextHp = Math.min(1, nextHp + option.hpHealPct)
    }
    if (nextHp !== exp.hpRatio) set.hpRatio = nextHp
    if (option.set.length > 0) set.flags = [...new Set([...exp.flags, ...option.set])]
    if (option.reward && !isRewardEmpty(option.reward)) {
      set.drops = [...exp.drops, { node: exp.position, reward: option.reward }]
    }
    await tx.update(expeditions).set(set).where(eq(expeditions.id, exp.id))
    return viewById(tx, exp.id)
  })
}

// ---------- 战斗 ----------

async function requireBattle(tx: Tx, exp: ExpRow): Promise<BattleRow> {
  const node = exp.map.nodes[exp.position]
  if (!isFightNode(node)) throw new TxAbort(400, "no_battle", "现在不在战斗节点上")
  const battle = await findBattle(tx, exp.id, exp.position)
  if (!battle) throw new TxAbort(409, "battle_missing", "这场战斗已经不在了，请返回地图重新进入")
  return battle
}

function inputsOf(exp: ExpRow, ids: number[]): BattleInputCard[] {
  const byId = new Map(exp.pool.map((entry) => [entry.userCardId, entry]))
  return ids.map((uid) => {
    const entry = byId.get(uid)
    if (!entry) throw new TxAbort(409, "pool_mismatch", "出征卡池和阵容对不上，请刷新后重新进入")
    return { uid, cardId: entry.face.id, face: entry.face, chips: entry.chips ?? [] }
  })
}

function replayInput(exp: ExpRow, battle: BattleRow): ReplayInput {
  return {
    encounter: battle.encounter,
    cards: inputsOf(exp, battle.lineup),
    bench: inputsOf(exp, battle.bench),
    seed: battle.seed,
    apMax: battle.apMax,
    hpRatio: battle.hpRatioStart,
    swapUnlockTurn: swapUnlockTurnOf(exp.allocation),
  }
}

export async function chooseLineup(userId: string, lineup: number[], now = Date.now()): Promise<ExpeditionView> {
  await expireDue(userId, now)
  return db.transaction(async (tx) => {
    const exp = await requireOpen(tx, userId, now)
    requireActive(exp)
    const battle = await requireBattle(tx, exp)
    if (battle.status !== "preparing" && !(battle.status === "fighting" && battle.actions.length === 0)) {
      throw new TxAbort(400, "already_started", "这场战斗已经开始，不能再换阵容")
    }

    if (lineup.length !== exp.allocation.slots) {
      throw new TxAbort(400, "bad_lineup", `要选满 ${exp.allocation.slots} 张上场卡，你选了 ${lineup.length} 张`)
    }
    const inPool = new Set(exp.pool.map((entry) => entry.userCardId))
    if (new Set(lineup).size !== lineup.length || lineup.some((id) => !inPool.has(id))) {
      throw new TxAbort(400, "bad_lineup", "上场的卡必须来自出征卡池，且不能重复")
    }
    const chosen = new Set(lineup)
    const bench = exp.pool.map((entry) => entry.userCardId).filter((id) => !chosen.has(id))
    await tx
      .update(expeditionBattles)
      .set({ lineup, bench, actions: [], status: "fighting", updatedAt: new Date() })
      .where(eq(expeditionBattles.id, battle.id))
    await tx.update(expeditions).set({ updatedAt: new Date() }).where(eq(expeditions.id, exp.id))
    return viewById(tx, exp.id)
  })
}

/** 更新图鉴：击败数 + 这场揭开的隐藏弱点（败北的战斗也记发现） */
async function recordBestiary(tx: Tx, userId: string, enemyId: string, won: boolean, found: string[]) {
  const [row] = await tx
    .select()
    .from(bestiary)
    .where(and(eq(bestiary.userId, userId), eq(bestiary.enemyId, enemyId)))
    .limit(1)
  const hiddenFound = [...new Set([...(row?.hiddenFound ?? []), ...found])]
  const defeated = (row?.defeated ?? 0) + (won ? 1 : 0)
  await tx
    .insert(bestiary)
    .values({ userId, enemyId, defeated, hiddenFound })
    .onConflictDoUpdate({ target: [bestiary.userId, bestiary.enemyId], set: { defeated, hiddenFound } })
}

/**
 * 追加操作：服务端拿快照里的遭遇、卡池、种子，把整场战斗从头复算一遍。
 * base 是客户端以为服务器已经有的操作条数，对不上就拒绝（防止重复提交）。
 */
export async function appendActions(
  userId: string,
  base: number,
  actions: BattleAction[],
  now = Date.now(),
): Promise<ExpeditionView> {
  await expireDue(userId, now)
  return db.transaction(async (tx) => {
    const exp = await requireOpen(tx, userId, now)
    requireActive(exp)
    const battle = await requireBattle(tx, exp)
    if (battle.status !== "fighting") {
      throw new TxAbort(400, "not_fighting", battle.status === "preparing" ? "先选好上场阵容" : "这场战斗已经结束")
    }
    if (base !== battle.actions.length) {
      throw new TxAbort(409, "out_of_sync", "操作记录和服务器对不上，请刷新后继续", { have: battle.actions.length })
    }
    const all = [...battle.actions, ...actions]
    if (all.length > MAX_ACTIONS_PER_BATTLE) throw new TxAbort(400, "too_many_actions", "这场战斗的操作太多了")

    const result = replayBattle(replayInput(exp, battle), all)
    if (result.invalidAt !== null) {
      throw new TxAbort(400, "invalid_action", result.error ?? "操作不合法", {
        index: result.invalidAt - battle.actions.length,
      })
    }

    const state = result.state
    const patch: Partial<typeof expeditionBattles.$inferInsert> = { actions: all, updatedAt: new Date() }

    if (state.phase === "won" || state.phase === "lost") {
      const won = state.phase === "won"
      patch.status = state.phase
      await recordBestiary(tx, userId, battle.encounter.enemy.id, won, state.hiddenFound)
      await tx.insert(battleAttempts).values({
        userId,
        expeditionId: exp.id,
        mapId: exp.mapId,
        nodeId: battle.nodeId,
        enemyId: battle.encounter.enemy.id,
        won,
        stars: won ? evaluateStars(state).count : null,
        cards: inputsOf(exp, battle.lineup).map(({ uid, face }) => ({
          userCardId: uid,
          rarity: face.rarity,
          level: face.level,
          constellation: face.constellation,
          hero: face.isHero === true,
          skills: face.skills.map((skill) => skill.id),
        })),
      })

      if (won) {
        const stars = evaluateStars(state).count
        patch.stars = stars
        await recordQuestEvent(tx, userId, "expedition-win", { mapKind: exp.map.kind, mapId: exp.mapId, now })
        const node = exp.map.nodes[exp.position]
        const table = isFightNode(node) ? rewardTable(node.rewards) : undefined
        const repeatMainRun = exp.map.kind === "main" && (await isRepeatMainClear(tx, userId, exp.mapId, exp.map.kind))
        const progress =
          exp.map.kind === "main"
            ? await nodeRewardProgress(tx, userId, exp.mapId, exp.position, repeatMainRun)
            : { claimedStarMask: 0, prevLootMult: 0 }
        const curLootMult = lootMultOf(exp)
        const reward = table
          ? rollRewardTable(table, {
              seed: exp.seed,
              stream: `loot-${exp.position}`,
              stars,
              lootMult: curLootMult,
              claimedStarMask: progress.claimedStarMask,
              prevLootMult: progress.prevLootMult,
              repeatMainRun,
            })
          : undefined
        await tx
          .update(expeditions)
          .set({
            nodeDone: true,
            hpRatio: Math.min(1, Math.max(0, state.teamHp / state.teamHpMax)),
            drops:
              reward && !isRewardEmpty(reward)
                ? [...exp.drops.filter((d) => d.node !== exp.position), { node: exp.position, reward, lootMult: curLootMult }]
                : exp.drops.filter((d) => d.node !== exp.position),
            updatedAt: new Date(),
          })
          .where(eq(expeditions.id, exp.id))
      }
    }
    await tx.update(expeditionBattles).set(patch).where(eq(expeditionBattles.id, battle.id))
    return viewById(tx, exp.id)
  })
}

/** 同种子重打本战（战败免费重试，或获胜后在离开该节点前重打凹三星并回滚本次掉落与血量） */
export async function retryBattle(userId: string, now = Date.now()): Promise<ExpeditionView> {
  await expireDue(userId, now)
  return db.transaction(async (tx) => {
    const exp = await requireOpen(tx, userId, now)
    requireActive(exp)
    const battle = await requireBattle(tx, exp)
    if (battle.status !== "lost" && battle.status !== "won") {
      throw new TxAbort(400, "not_finished", "只有已结束的战斗才能重打")
    }
    if (battle.status === "won" && exp.position !== battle.nodeId) {
      throw new TxAbort(400, "already_moved", "已经离开该节点，不能再重打本战")
    }
    await tx
      .update(expeditionBattles)
      .set({
        status: "preparing",
        lineup: [],
        bench: [],
        actions: [],
        stars: null,
        retries: battle.retries + 1,
        updatedAt: new Date(),
      })
      .where(eq(expeditionBattles.id, battle.id))
    const expPatch: Partial<typeof expeditions.$inferInsert> = { updatedAt: new Date() }
    if (battle.status === "won") {
      expPatch.nodeDone = false
      expPatch.hpRatio = battle.hpRatioStart
      expPatch.drops = exp.drops.filter((d) => d.node !== battle.nodeId)
    }
    await tx.update(expeditions).set(expPatch).where(eq(expeditions.id, exp.id))
    return viewById(tx, exp.id)
  })
}

/** 保存远征内快照（单局保留 3 个槽位，在非战斗中/胜后可随时保存） */
export async function saveSnapshot(userId: string, slot: 1 | 2 | 3, now = Date.now()): Promise<ExpeditionView> {
  await expireDue(userId, now)
  return db.transaction(async (tx) => {
    const exp = await requireOpen(tx, userId, now)
    requireActive(exp)
    const node = exp.map.nodes[exp.position]
    const current = node && isFightNode(node) ? await findBattle(tx, exp.id, exp.position) : undefined
    if (current && (current.status === "fighting" || current.status === "lost")) {
      throw new TxAbort(400, "battle_in_progress", "战斗进行中或战败状态下不能保存快照，请先结束本场或重试")
    }
    const battles = await tx
      .select()
      .from(expeditionBattles)
      .where(eq(expeditionBattles.expeditionId, exp.id))
      .orderBy(asc(expeditionBattles.id))
    const record: ExpeditionSnapshotRecord = {
      slot,
      position: exp.position,
      nodeDone: exp.nodeDone,
      flags: [...exp.flags],
      hpRatio: exp.hpRatio,
      threat: exp.threat,
      drops: exp.drops.map((d) => ({ ...d })),
      battles: battles.map((b) => ({
        nodeId: b.nodeId,
        status: b.status,
        encounter: b.encounter,
        seed: b.seed,
        apMax: b.apMax,
        hpRatioStart: b.hpRatioStart,
        lineup: [...b.lineup],
        bench: [...b.bench],
        actions: [...b.actions],
        retries: b.retries,
        stars: b.stars,
      })),
      savedAt: new Date(now).toISOString(),
    }
    const nextSnapshots = [...(exp.snapshots ?? []).filter((s) => s.slot !== slot), record].sort((a, b) => a.slot - b.slot)
    await tx
      .update(expeditions)
      .set({ snapshots: nextSnapshots, updatedAt: new Date(now) })
      .where(eq(expeditions.id, exp.id))
    return viewById(tx, exp.id)
  })
}

/** 读取远征内快照：回滚进度、血量、暂存掉落与战斗记录 */
export async function loadSnapshot(userId: string, slot: 1 | 2 | 3, now = Date.now()): Promise<ExpeditionView> {
  await expireDue(userId, now)
  return db.transaction(async (tx) => {
    const exp = await requireOpen(tx, userId, now)
    requireActive(exp)
    const snap = (exp.snapshots ?? []).find((s) => s.slot === slot)
    if (!snap) throw new TxAbort(404, "snapshot_not_found", `槽位 ${slot} 还没有保存快照`)
    await tx
      .update(expeditions)
      .set({
        position: snap.position,
        nodeDone: snap.nodeDone,
        flags: snap.flags,
        hpRatio: snap.hpRatio,
        threat: snap.threat,
        drops: snap.drops,
        updatedAt: new Date(now),
      })
      .where(eq(expeditions.id, exp.id))
    await tx.delete(expeditionBattles).where(eq(expeditionBattles.expeditionId, exp.id))
    if (snap.battles.length > 0) {
      const stamp = new Date(now)
      await tx.insert(expeditionBattles).values(
        snap.battles.map((b) => ({
          expeditionId: exp.id,
          nodeId: b.nodeId,
          status: b.status,
          encounter: b.encounter,
          seed: b.seed,
          apMax: b.apMax,
          hpRatioStart: b.hpRatioStart,
          lineup: b.lineup,
          bench: b.bench,
          actions: b.actions,
          retries: b.retries,
          stars: b.stars,
          createdAt: stamp,
          updatedAt: stamp,
        })),
      )
    }
    return viewById(tx, exp.id)
  })
}

// ---------- 结算 ----------

/**
 * 结束一次出征：算奖励、发奖励、写图鉴之外的记录。必须在事务里，且已经锁了用户和这条出征。
 */
async function finalize(tx: Tx, exp: ExpRow, end: ExpeditionEnd, now: number): Promise<ExpeditionSettlement> {
  const battles = await loadBattleResults(tx, exp.id)
  const stars = totalStars(battles)
  const maxStars = maxMapStars(exp.map)
  const cleared = end === "cleared" || (end === "expired" && atEnd(exp))
  const status = difficultyStatus(exp.map, exp.threat)
  const objectives: ObjectiveResult[] = (exp.map.objectives ?? []).map((objective) => ({
    text: objectiveText(objective),
    met: cleared && objectiveMet(objective, { tier: status.tier, flags: exp.flags }),
  }))
  const objectivesMet = objectives.filter((o) => o.met).length
  /** 写了通关目标的图，通关星数 = 达成的目标数；没写的还按战斗星数折算 */
  const clearTier = exp.map.objectives?.length ? objectivesMet : mapStarTier(stars, maxStars)
  let rewards: Reward = {}
  if (end !== "abandoned") {
    const parts: Reward[] = exp.drops.map((drop) => drop.reward)
    if (cleared) {
      const table = rewardTable(exp.map.rewards)
      if (table) {
        const [before] = await tx
          .select({ clears: mapClears.clears, bestLootMult: mapClears.bestLootMult })
          .from(mapClears)
          .where(and(eq(mapClears.userId, exp.userId), eq(mapClears.mapId, exp.mapId)))
          .limit(1)
        const firstClear = !before || before.clears === 0
        const prevClearMult = exp.map.kind === "main" && !firstClear ? Math.max(1, before.bestLootMult) : 0
        parts.push(
          rollRewardTable(table, {
            seed: exp.seed,
            stream: "clear",
            stars: clearTier,
            firstClear,
            lootMult: status.lootMult,
            prevLootMult: prevClearMult,
            repeatMainRun: exp.map.kind === "main" && !firstClear,
          }),
        )
      }
    }
    rewards = mergeRewards(...parts)

    if (exp.map.kind === "main") {
      const nowDate = new Date(now)
      const nodeUpdates = new Map<string, { mask: number; lootMult: number }>()
      for (const drop of exp.drops) {
        const prev = nodeUpdates.get(drop.node)
        nodeUpdates.set(drop.node, {
          mask: prev?.mask ?? 0,
          lootMult: Math.max(prev?.lootMult ?? 0, drop.lootMult ?? 1),
        })
      }
      for (const b of battles) {
        if (b.status !== "won") continue
        const newMask = b.stars && b.stars > 0 ? (1 << Math.min(3, b.stars)) - 1 : 0
        const prev = nodeUpdates.get(b.nodeId)
        nodeUpdates.set(b.nodeId, {
          mask: (prev?.mask ?? 0) | newMask,
          lootMult: Math.max(prev?.lootMult ?? 0, 1),
        })
      }
      for (const [nodeId, info] of nodeUpdates) {
        if (info.mask === 0 && info.lootMult === 0) continue
        await tx
          .insert(expeditionNodeStars)
          .values({
            userId: exp.userId,
            mapId: exp.mapId,
            nodeId,
            claimedMask: info.mask,
            bestLootMult: info.lootMult,
            updatedAt: nowDate,
          })
          .onConflictDoUpdate({
            target: [expeditionNodeStars.userId, expeditionNodeStars.mapId, expeditionNodeStars.nodeId],
            set: {
              claimedMask: sql`${expeditionNodeStars.claimedMask} | ${info.mask}`,
              bestLootMult: sql`GREATEST(${expeditionNodeStars.bestLootMult}, ${info.lootMult})`,
              updatedAt: nowDate,
            },
          })
      }
    }
  }

  const { playerExp = 0, cardExp = 0, expPool = 0, modChips: chipSpecs = [], ...attachment } = rewards
  // 芯片的类型和小词条在这里一次性掷定（同一远征种子永远一样），不在掉落表里写死
  if (MOD_SYSTEM_ENABLED && chipSpecs.length > 0) {
    await grantModChips(tx, exp.userId, rollChipDrafts(exp.seed, "reward-chips", chipSpecs))
  }
  const viaMail = end === "expired"
  if (viaMail && !isAttachmentEmpty(attachment)) {
    await sendMail(
      exp.userId,
      {
        kind: "expedition",
        title: `远征到期结算：${exp.map.name}`,
        body: `你在「${exp.map.name}」的出征到期了，已拿到的奖励随这封邮件发给你。`,
        attachment,
      },
      tx,
    )
  } else if (!viaMail && !isAttachmentEmpty(attachment)) {
    await grantAttachment(tx, exp.userId, attachment, { source: "expedition", sourceRef: String(exp.id) })
  }
  await addPlayerExperience(tx, exp.userId, playerExp, now)
  await addCardExperience(
    tx,
    exp.userId,
    exp.pool.map((entry) => entry.userCardId),
    cardExp,
  )
  if (expPool > 0) {
    await addExpPool(tx, exp.userId, expPool, { source: "expedition", sourceRef: String(exp.id) })
  }

  if (cleared) {
    const questContext = { mapKind: exp.map.kind, mapId: exp.mapId, now }
    await recordQuestEvent(tx, exp.userId, "expedition-clear", questContext)
    await recordQuestEvent(tx, exp.userId, "expedition-tier", { ...questContext, value: status.tier })
    const fullTier = exp.map.objectives?.length ?? 3
    if (clearTier >= fullTier) await recordQuestEvent(tx, exp.userId, "expedition-perfect", questContext)
    const date = new Date(now)
    const [row] = await tx
      .select()
      .from(mapClears)
      .where(and(eq(mapClears.userId, exp.userId), eq(mapClears.mapId, exp.mapId)))
      .limit(1)
    if (row) {
      await tx
        .update(mapClears)
        .set({
          bestStars: Math.max(row.bestStars, stars),
          bestObjectives: Math.max(row.bestObjectives, objectivesMet),
          bestLootMult: Math.max(row.bestLootMult, status.lootMult),
          clears: row.clears + 1,
          lastClearedAt: date,
        })
        .where(and(eq(mapClears.userId, exp.userId), eq(mapClears.mapId, exp.mapId)))
    } else {
      await tx.insert(mapClears).values({
        userId: exp.userId,
        mapId: exp.mapId,
        bestStars: stars,
        bestObjectives: objectivesMet,
        bestLootMult: status.lootMult,
        clears: 1,
        firstClearedAt: date,
        lastClearedAt: date,
      })
    }
  }

  const settlement: ExpeditionSettlement = {
    end,
    rewards,
    stars,
    maxStars,
    tier: status.tier,
    objectives,
    viaMail,
  }
  await tx
    .update(expeditions)
    .set({
      status: end === "abandoned" ? "abandoned" : end === "expired" ? "expired" : "settled",
      endReason: end,
      settlement,
      endedAt: new Date(now),
      updatedAt: new Date(now),
    })
    .where(eq(expeditions.id, exp.id))
  return settlement
}

/** 结算：走到终点是「通关结算」，中途是「到此结算」（只给已经攒下的奖励） */
export async function settleExpedition(userId: string, now = Date.now()): Promise<ExpeditionSettlement> {
  await expireDue(userId, now)
  return db.transaction(async (tx) => {
    const exp = await requireOpen(tx, userId, now)
    return finalize(tx, exp, atEnd(exp) ? "cleared" : "early", now)
  })
}

/** 放弃：什么奖励都不要 */
export async function abandonExpedition(userId: string, now = Date.now()): Promise<ExpeditionSettlement> {
  await expireDue(userId, now)
  return db.transaction(async (tx) => {
    const exp = await requireOpen(tx, userId, now)
    return finalize(tx, exp, "abandoned", now)
  })
}

export async function suspendExpedition(userId: string, now = Date.now()): Promise<ExpeditionView> {
  await expireDue(userId, now)
  return db.transaction(async (tx) => {
    const exp = await requireOpen(tx, userId, now)
    await tx.update(expeditions).set({ status: "suspended", updatedAt: new Date(now) }).where(eq(expeditions.id, exp.id))
    return viewById(tx, exp.id)
  })
}

export async function resumeExpedition(userId: string, now = Date.now()): Promise<ExpeditionView> {
  await expireDue(userId, now)
  return db.transaction(async (tx) => {
    const exp = await requireOpen(tx, userId, now)
    await tx.update(expeditions).set({ status: "active", updatedAt: new Date(now) }).where(eq(expeditions.id, exp.id))
    return viewById(tx, exp.id)
  })
}

/**
 * 到期检查（读取远征时顺便做，不用定时任务）：超过 24 小时或换图了的出征，
 * 已经拿到的奖励以邮件发到邮箱。每条单独一个事务；失败的保留，下次再试。
 */
export async function expireDue(userId: string, now = Date.now()): Promise<number> {
  const open = await db
    .select({ id: expeditions.id, expiresAt: expeditions.expiresAt })
    .from(expeditions)
    .where(and(eq(expeditions.userId, userId), inArray(expeditions.status, [...OPEN])))
  let done = 0
  for (const { id, expiresAt } of open) {
    if (expiresAt.getTime() > now) continue
    try {
      await db.transaction(async (tx) => {
        await lockUser(tx, userId)
        const [exp] = await tx.select().from(expeditions).where(eq(expeditions.id, id)).for("update")
        if (!exp || !(OPEN as readonly string[]).includes(exp.status)) return
        await finalize(tx, exp, "expired", now)
        done += 1
      })
    } catch (error) {
      console.warn(`[expedition] 到期结算 ${id} 失败，保留：`, error)
    }
  }
  return done
}

// ---------- 读取 ----------

export async function getCurrentExpedition(userId: string, now = Date.now()): Promise<ExpeditionView | null> {
  await expireDue(userId, now)
  const exp = await loadOpen(db, userId)
  return exp ? buildView(db, exp) : null
}

export type MapRewardKind = "coins" | "exp" | "shards" | "packs" | "cards" | "essence"

export interface MapRewardPreview {
  drops: MapRewardKind[]
  firstClear: MapRewardKind[]
}

export interface MapListing {
  id: string
  kind: MapDef["kind"]
  name: string
  summary: string
  deckSize: number
  /** 这张图最多上场几张；不写按远征点数上限 7 */
  maxSlots: number
  /** 未首通时的进场等级同步上限；无限制或已首通则为 null */
  levelSyncCap: number | null
  fights: number
  maxStars: number
  /** 现在开始的话，这次出征什么时候结束；离换图不足一小时前端要提示 */
  endsAt: string
  startable: boolean
  /** 没解锁时的原因（一句话）；可以开始时是 null */
  lockedReason: string | null
  clears: number
  bestStars: number
  /** 这张图有几个通关目标、历史最多达成几个（没写目标是 0 / 0） */
  objectiveCount: number
  bestObjectives: number
  /** 本关可能出现的敌人弱点 / 推荐有利属性 */
  weaknesses: Element[]
  /** 本关主要掉落类型与首通奖励类型 */
  rewards: MapRewardPreview
  /** 1 档难度下本图敌人最高的 ATK / INT（可能来自不同敌人），准备页按它算减伤 */
  enemyPeak: { atk: number; int: number }
}

const REWARD_KIND_ORDER: readonly MapRewardKind[] = ["coins", "exp", "shards", "packs", "cards", "essence"]

function collectRewardKinds(reward: Reward | undefined, target: Set<MapRewardKind>) {
  if (!reward) return
  if ((reward.coins ?? 0) > 0) target.add("coins")
  if ((reward.expPool ?? 0) > 0 || (reward.cardExp ?? 0) > 0 || (reward.playerExp ?? 0) > 0) target.add("exp")
  if ((reward.items?.length ?? 0) > 0) target.add("shards")
  if ((reward.packs?.length ?? 0) > 0) target.add("packs")
  if ((reward.cards?.length ?? 0) > 0) target.add("cards")
  if ((reward.essence ?? 0) > 0) target.add("essence")
}

function summarizeMapMeta(map: MapDef): Pick<MapListing, "weaknesses" | "rewards" | "enemyPeak"> {
  const encounterIds = new Set<string>()
  const tableIds = new Set<string>()

  if (map.rewards) tableIds.add(map.rewards)
  for (const node of Object.values(map.nodes)) {
    if ((node.type === "battle" || node.type === "boss") && node.encounter) encounterIds.add(node.encounter)
    if ("rewards" in node && node.rewards) tableIds.add(node.rewards)
  }
  for (const pool of Object.values(map.pools ?? {})) {
    for (const entry of pool) {
      if ((entry.node.type === "battle" || entry.node.type === "boss") && entry.node.encounter) {
        encounterIds.add(entry.node.encounter)
      }
      if ("rewards" in entry.node && entry.node.rewards) tableIds.add(entry.node.rewards)
    }
  }
  if (map.generate) {
    if (map.generate.battleRewards) tableIds.add(map.generate.battleRewards)
    if (map.generate.bossRewards) tableIds.add(map.generate.bossRewards)
    if (map.generate.danger?.rewards) tableIds.add(map.generate.danger.rewards)
    for (const b of map.generate.battles) {
      encounterIds.add(b.encounter)
      if (b.rewards) tableIds.add(b.rewards)
    }
    for (const b of map.generate.bosses) {
      encounterIds.add(b.encounter)
      if (b.rewards) tableIds.add(b.rewards)
    }
    for (const c of map.generate.chests) {
      tableIds.add(c.rewards)
    }
  }

  const weakSet = new Set<Element>()
  const difficulty = difficultyOf(map)
  const enemyPeak = { atk: 0, int: 0 }
  for (const encId of encounterIds) {
    const encounter = BATTLE_CONTENT.encounters[encId]
    if (!encounter) continue
    const enemy = BATTLE_CONTENT.enemies[encounter.enemy]
    if (enemy) {
      enemyPeak.atk = Math.max(enemyPeak.atk, Math.round(enemy.stats.atk * (difficulty.atkMult[0] ?? 1)))
      enemyPeak.int = Math.max(enemyPeak.int, Math.round(enemy.stats.int * (difficulty.intMult[0] ?? 1)))
    }
    const els = encounter.recommend?.elements ?? enemy?.weaknesses ?? []
    for (const el of els) weakSet.add(el)
  }

  const dropsSet = new Set<MapRewardKind>()
  const firstSet = new Set<MapRewardKind>()
  for (const tableId of tableIds) {
    const table = WORLD_CONTENT.rewards[tableId]
    if (!table) continue
    collectRewardKinds(table.fixed, dropsSet)
    for (const entry of table.random?.entries ?? []) collectRewardKinds(entry.reward, dropsSet)
    for (const bonus of Object.values(table.starBonus ?? {})) collectRewardKinds(bonus, dropsSet)
    collectRewardKinds(table.firstClear, firstSet)
  }

  return {
    weaknesses: ELEMENTS.filter((el) => weakSet.has(el)),
    enemyPeak,
    rewards: {
      drops: REWARD_KIND_ORDER.filter((k) => dropsSet.has(k)),
      firstClear: REWARD_KIND_ORDER.filter((k) => firstSet.has(k)),
    },
  }
}

export async function listMaps(userId: string, now = Date.now()): Promise<MapListing[]> {
  const records = await db.select().from(mapClears).where(eq(mapClears.userId, userId))
  const byMap = new Map(records.map((row) => [row.mapId, row]))
  const unlockCtx = await loadUnlockContext(userId)
  const ordered = Object.entries(WORLD_CONTENT.maps)
    .filter(([, map]) => !(map.dev && IS_PRODUCTION))
    .sort(([aId, a], [bId, b]) => {
      const diff = (a.order ?? Number.MAX_SAFE_INTEGER) - (b.order ?? Number.MAX_SAFE_INTEGER)
      return diff !== 0 ? diff : aId.localeCompare(bId)
    })
  return ordered.map(([id, map]) => {
    const feature = mapFeature(map)
    const reason = feature && unlockCtx ? lockReason(feature, unlockCtx) : null
    const chapterLock =
      map.after && (byMap.get(map.after)?.clears ?? 0) <= 0
        ? `先通关《${WORLD_CONTENT.maps[map.after]?.name ?? map.after}》`
        : null
    const meta = summarizeMapMeta(map)
    const clears = byMap.get(id)?.clears ?? 0
    return {
      id,
      kind: map.kind,
      name: map.name,
      summary: map.summary,
      deckSize: map.deckSize,
      maxSlots: map.maxSlots ?? MAX_SLOTS,
      levelSyncCap: map.levelSyncCap !== undefined && clears <= 0 ? map.levelSyncCap : null,
      fights: countMapFights(map),
      maxStars: maxMapStars(map),
      endsAt: new Date(expiryOf(map, now)).toISOString(),
      startable: reason === null && chapterLock === null,
      lockedReason: feature && reason ? lockMessage(feature, reason) : chapterLock,
      clears,
      bestStars: byMap.get(id)?.bestStars ?? 0,
      objectiveCount: map.objectives?.length ?? 0,
      bestObjectives: byMap.get(id)?.bestObjectives ?? 0,
      weaknesses: meta.weaknesses,
      rewards: meta.rewards,
      enemyPeak: meta.enemyPeak,
    }
  })
}
