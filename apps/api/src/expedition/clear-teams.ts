import { and, asc, desc, eq, inArray, isNull, ne } from "drizzle-orm"

import { allocationError } from "@choke/shared/expedition-points"
import { mapFeature } from "@choke/shared/expedition/content"
import type { ClearTeam, ClearTeamsView } from "@choke/shared/expedition/view"
import { MOD_SYSTEM_ENABLED } from "@choke/shared/feature-flags"
import { isHeroCardId } from "@choke/shared/progression"

import { IS_PRODUCTION } from "../auth/env"
import { CARD_TYPES } from "../card-types"
import { CONTENT_VERSION, WORLD_CONTENT } from "../content"
import { db } from "../db/client"
import { cards, expeditionBattles, expeditions, mapClears, userCards, users } from "../db/schema"
import { TxAbort } from "../tx"
import { assertFeature } from "../unlocks"
import { listedUserCardIds } from "./locks"

const OTHERS_LIMIT = 20
const MINE_LIMIT = 5

type ExpRow = typeof expeditions.$inferSelect

/** 只认走到终点并结算的出征；到期自动结算的不算 */
const clearedOn = (mapId: string) => and(eq(expeditions.mapId, mapId), eq(expeditions.endReason, "cleared"))

/** 别人的通关记录：每人只取最近一次，再按时间倒序；封存账号不展示 */
async function loadOthers(userId: string, mapId: string): Promise<{ exp: ExpRow; username: string }[]> {
  const latest = db
    .selectDistinctOn([expeditions.userId], { id: expeditions.id, endedAt: expeditions.endedAt })
    .from(expeditions)
    .where(and(clearedOn(mapId), ne(expeditions.userId, userId)))
    .orderBy(expeditions.userId, desc(expeditions.endedAt))
    .as("latest")
  return db
    .select({ exp: expeditions, username: users.username })
    .from(latest)
    .innerJoin(expeditions, eq(expeditions.id, latest.id))
    .innerJoin(users, and(eq(users.id, expeditions.userId), isNull(users.sealedAt)))
    .orderBy(desc(latest.endedAt))
    .limit(OTHERS_LIMIT)
}

async function loadOwnedCards(userId: string) {
  return db
    .select({ userCardId: userCards.id, cardId: userCards.cardId, cardType: cards.cardType })
    .from(userCards)
    .innerJoin(cards, eq(cards.id, userCards.cardId))
    .where(eq(userCards.userId, userId))
    .orderBy(desc(userCards.level), desc(userCards.constellation), asc(userCards.id))
}

/**
 * 某张图的历史通关配队。阵容直接取自出征快照，是通关当时的练度。
 * 解锁条件和开始出征一致：还打不了的图不给看。
 */
export async function listClearTeams(userId: string, mapId: string): Promise<ClearTeamsView> {
  const map = WORLD_CONTENT.maps[mapId]
  if (!map || (map.dev && IS_PRODUCTION)) throw new TxAbort(404, "unknown_map", "没有这张地图")
  const feature = mapFeature(map)
  if (feature) await assertFeature(userId, feature)
  if (map.after) {
    const [prev] = await db
      .select({ clears: mapClears.clears })
      .from(mapClears)
      .where(and(eq(mapClears.userId, userId), eq(mapClears.mapId, map.after)))
      .limit(1)
    if (!prev || prev.clears <= 0) {
      const name = WORLD_CONTENT.maps[map.after]?.name ?? map.after
      throw new TxAbort(409, "map_locked", `先通关《${name}》才能查看这张图的配队`)
    }
  }

  const [viewer] = await db
    .select({ level: users.playerLevel, username: users.username })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1)
  if (!viewer) throw new TxAbort(404, "not_found", "用户不存在")

  const mine = await db
    .select()
    .from(expeditions)
    .where(and(clearedOn(mapId), eq(expeditions.userId, userId)))
    .orderBy(desc(expeditions.endedAt))
    .limit(MINE_LIMIT)
  // 替补可以不带满；地图改小携带张数后，超出的旧配队套不上了
  const fits = (exp: ExpRow) => exp.pool.length >= exp.allocation.slots && exp.pool.length <= map.deckSize
  const mineRows = mine.filter(fits).map((exp) => ({ exp, username: viewer.username }))
  const otherRows = (await loadOthers(userId, mapId)).filter((row) => fits(row.exp))

  const ids = [...mineRows, ...otherRows].map((row) => row.exp.id)
  const battles =
    ids.length === 0
      ? []
      : await db
          .select({
            expeditionId: expeditionBattles.expeditionId,
            nodeId: expeditionBattles.nodeId,
            encounter: expeditionBattles.encounter,
            lineup: expeditionBattles.lineup,
            stars: expeditionBattles.stars,
            retries: expeditionBattles.retries,
          })
          .from(expeditionBattles)
          .where(and(inArray(expeditionBattles.expeditionId, ids), eq(expeditionBattles.status, "won")))
          .orderBy(asc(expeditionBattles.id))

  const owned = await loadOwnedCards(userId)
  const listed = await listedUserCardIds(
    db,
    owned.map((row) => row.userCardId),
  )
  const available = owned.filter((row) => !listed.has(row.userCardId))

  const toTeam = ({ exp, username }: { exp: ExpRow; username: string }): ClearTeam => {
    const used = new Set<number>()
    /** 本体卡每人不同，按「各自的本体卡」对应；其余按同一张卡匹配，优先练度高的 */
    const match = (cardId: string, isHero: boolean) => {
      const found = available.find(
        (row) =>
          !used.has(row.userCardId) &&
          (isHero ? row.cardType === CARD_TYPES.hero || isHeroCardId(row.cardId) : row.cardId === cardId),
      )
      if (found) used.add(found.userCardId)
      return found?.userCardId ?? null
    }
    return {
      expeditionId: exp.id,
      userId: exp.userId,
      username,
      clearedAt: (exp.endedAt ?? exp.updatedAt).toISOString(),
      outdated: exp.contentVersion !== CONTENT_VERSION,
      allocation: exp.allocation,
      allocationProblem: allocationError(exp.allocation, viewer.level),
      stars: exp.settlement?.stars ?? 0,
      tier: exp.settlement?.tier ?? 0,
      objectivesMet: exp.settlement?.objectives.filter((objective) => objective.met).length ?? 0,
      cards: exp.pool.map((entry) => {
        const face = { ...entry.face }
        delete face.serial
        return {
          userCardId: entry.userCardId,
          face,
          chips: MOD_SYSTEM_ENABLED ? (entry.chips ?? []) : [],
          ownedUserCardId: match(face.id, Boolean(face.isHero) || isHeroCardId(face.id)),
        }
      }),
      fights: battles
        .filter((battle) => battle.expeditionId === exp.id)
        .map((battle) => ({
          nodeId: battle.nodeId,
          enemyName: battle.encounter.enemy.name,
          lineup: battle.lineup,
          stars: battle.stars ?? 0,
          retries: battle.retries,
        })),
    }
  }

  return { mapId, mine: mineRows.map(toTeam), others: otherRows.map(toTeam) }
}
