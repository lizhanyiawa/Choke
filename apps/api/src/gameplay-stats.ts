/** 数据监控后台的玩法统计：卡牌养成现状、远征结果、输了之后玩家改了什么 */
import { asc, gte, sql } from "drizzle-orm"

import { CONTENT } from "@choke/shared/content"
import { skillById } from "@choke/shared/skills"

import { db } from "./db/client"
import { battleAttempts, type AttemptCard } from "./db/schema"
import { RARITY_ORDER } from "./gacha/pools"

const rowsOf = <T>(result: unknown): T[] =>
  (Array.isArray(result) ? result : ((result as { rows?: T[] }).rows ?? [])) as T[]
const num = (value: unknown): number => Number(value) || 0
const ratio = (part: number, whole: number) => (whole > 0 ? part / whole : 0)
const at = (date: Date) => sql`${date.toISOString()}::timestamptz`

type Attempt = typeof battleAttempts.$inferSelect

/** 当前全服卡牌养成现状，不受时间窗口影响 */
async function loadOwned() {
  const { levelCap, constellationCap } = CONTENT.progression.card
  const [rarityRows, heroRows] = await Promise.all([
    db.execute(sql`
      select c.rarity,
             count(*)::int as cards,
             count(distinct uc.user_id)::int as owners,
             avg(uc.level)::float8 as avg_level,
             avg(uc.constellation)::float8 as avg_constellation,
             (count(*) filter (where uc.level >= ${levelCap.normal}))::int as max_level,
             (count(*) filter (where uc.constellation >= ${constellationCap.normal}))::int as max_constellation
      from user_cards uc
      join cards c on c.id = uc.card_id
      join users u on u.id = uc.user_id
      where u.sealed_at is null and c.card_type <> 'hero'
      group by c.rarity
    `),
    db.execute(sql`
      select uc.constellation, count(*)::int as n
      from user_cards uc
      join cards c on c.id = uc.card_id
      join users u on u.id = uc.user_id
      where u.sealed_at is null and c.card_type = 'hero'
      group by uc.constellation
      order by uc.constellation
    `),
  ])
  const byRarity = new Map(rowsOf<Record<string, unknown>>(rarityRows).map((row) => [row.rarity, row]))
  return {
    rarities: RARITY_ORDER.map((rarity) => {
      const row = byRarity.get(rarity)
      return {
        rarity: rarity as string,
        cards: num(row?.cards),
        owners: num(row?.owners),
        avgLevel: num(row?.avg_level),
        avgConstellation: num(row?.avg_constellation),
        maxLevel: num(row?.max_level),
        maxConstellation: num(row?.max_constellation),
      }
    }),
    heroConstellations: rowsOf<{ constellation: unknown; n: unknown }>(heroRows).map((row) => ({
      constellation: num(row.constellation),
      players: num(row.n),
    })),
  }
}

async function loadRerolls(start: Date) {
  // 每次洗技能固定扣一次碎片，按碎片流水计次
  const [row] = rowsOf<Record<string, unknown>>(
    await db.execute(sql`
      select count(*)::int as times,
             count(distinct user_id)::int as players,
             count(distinct source_ref)::int as cards
      from ledger_entries
      where created_at >= ${at(start)} and source = 'skill-reroll' and kind = 'item'
    `),
  )
  return { times: num(row?.times), players: num(row?.players), cards: num(row?.cards) }
}

function usageOf(attempts: Attempt[]) {
  const all = attempts.flatMap((attempt) => attempt.cards.map((card) => ({ card, won: attempt.won })))
  const skills = new Map<string, { picks: number; wins: number }>()
  for (const { card, won } of all) {
    for (const id of card.skills) {
      const stat = skills.get(id) ?? { picks: 0, wins: 0 }
      stat.picks += 1
      if (won) stat.wins += 1
      skills.set(id, stat)
    }
  }
  return {
    cardPicks: all.length,
    rarities: RARITY_ORDER.map((rarity) => {
      const picks = all.filter((each) => each.card.rarity === rarity)
      return {
        rarity: rarity as string,
        picks: picks.length,
        share: ratio(picks.length, all.length),
        avgLevel: ratio(picks.reduce((sum, each) => sum + each.card.level, 0), picks.length),
        avgConstellation: ratio(picks.reduce((sum, each) => sum + each.card.constellation, 0), picks.length),
      }
    }),
    distinctSkills: skills.size,
    skills: [...skills]
      .sort(([, a], [, b]) => b.picks - a.picks)
      .slice(0, 30)
      .map(([id, stat]) => ({
        id,
        name: skillById(id)?.name ?? id,
        picks: stat.picks,
        winRate: ratio(stat.wins, stat.picks),
      })),
  }
}

const RANK = new Map<string, number>(RARITY_ORDER.map((rarity, index) => [rarity, index]))

function diff(before: AttemptCard[], after: AttemptCard[]) {
  const previous = new Map(before.map((card) => [card.userCardId, card]))
  const swapped = before.length !== after.length || after.some((card) => !previous.has(card.userCardId))
  const kept = after.flatMap((card) => {
    const old = previous.get(card.userCardId)
    return old ? [{ old, card }] : []
  })
  const rankSum = (cards: AttemptCard[]) => cards.reduce((sum, card) => sum + (RANK.get(card.rarity) ?? 0), 0)
  return {
    swapped,
    rerolled: kept.some(({ old, card }) => [...old.skills].sort().join() !== [...card.skills].sort().join()),
    trained: kept.some(({ old, card }) => card.level > old.level || card.constellation > old.constellation),
    rarerTeam: swapped && rankSum(after) > rankSum(before),
  }
}

/** 每一次战败，对照同一玩家下一次打同图同节点时的阵容；几种改动可以同时发生 */
export function afterLossOf(attempts: Attempt[]) {
  const pending = new Map<string, Attempt>()
  const result = { losses: 0, followed: 0, swapped: 0, rerolled: 0, trained: 0, rarerTeam: 0, unchanged: 0, wonNext: 0 }
  for (const attempt of attempts) {
    const key = `${attempt.userId}|${attempt.mapId}|${attempt.nodeId}|${attempt.enemyId}`
    const lost = pending.get(key)
    if (lost) {
      const change = diff(lost.cards, attempt.cards)
      result.followed += 1
      if (change.swapped) result.swapped += 1
      if (change.rerolled) result.rerolled += 1
      if (change.trained) result.trained += 1
      if (change.rarerTeam) result.rarerTeam += 1
      if (!change.swapped && !change.rerolled && !change.trained) result.unchanged += 1
      if (attempt.won) result.wonNext += 1
      pending.delete(key)
    }
    if (!attempt.won) {
      result.losses += 1
      pending.set(key, attempt)
    }
  }
  return result
}

async function loadExpedition(start: Date) {
  const [runRows, battleRows] = await Promise.all([
    db.execute(sql`
      select map_id, max(map ->> 'name') as name,
             count(*)::int as runs,
             count(distinct user_id)::int as players,
             (count(*) filter (where end_reason = 'cleared'))::int as cleared,
             (count(*) filter (where end_reason = 'early'))::int as early,
             (count(*) filter (where end_reason = 'abandoned'))::int as abandoned,
             (count(*) filter (where end_reason = 'expired'))::int as expired,
             (count(*) filter (where status in ('active', 'suspended')))::int as open
      from expeditions
      where started_at >= ${at(start)}
      group by map_id
      order by runs desc, map_id
    `),
    db.execute(sql`
      select a.map_id, a.node_id,
             max(e.map ->> 'name') as map_name,
             max(b.encounter -> 'enemy' ->> 'name') as enemy_name,
             a.enemy_id,
             count(*)::int as attempts,
             (count(*) filter (where a.won))::int as wins,
             count(distinct a.user_id)::int as players,
             avg(a.stars)::float8 as avg_stars
      from battle_attempts a
      left join expeditions e on e.id = a.expedition_id
      left join expedition_battles b on b.expedition_id = a.expedition_id and b.node_id = a.node_id
      where a.created_at >= ${at(start)}
      group by a.map_id, a.node_id, a.enemy_id
      order by attempts desc, a.map_id, a.node_id
      limit 60
    `),
  ])
  return {
    maps: rowsOf<Record<string, unknown>>(runRows).map((row) => ({
      mapId: String(row.map_id),
      name: String(row.name ?? row.map_id),
      runs: num(row.runs),
      players: num(row.players),
      cleared: num(row.cleared),
      early: num(row.early),
      abandoned: num(row.abandoned),
      expired: num(row.expired),
      open: num(row.open),
    })),
    battles: rowsOf<Record<string, unknown>>(battleRows).map((row) => ({
      mapName: String(row.map_name ?? row.map_id),
      nodeId: String(row.node_id),
      enemy: String(row.enemy_name ?? row.enemy_id),
      attempts: num(row.attempts),
      players: num(row.players),
      winRate: ratio(num(row.wins), num(row.attempts)),
      avgStars: row.avg_stars == null ? null : num(row.avg_stars),
    })),
  }
}

export async function loadGameplay(start: Date) {
  const [owned, rerolls, expedition, attempts] = await Promise.all([
    loadOwned(),
    loadRerolls(start),
    loadExpedition(start),
    db.select().from(battleAttempts).where(gte(battleAttempts.createdAt, start)).orderBy(asc(battleAttempts.id)),
  ])
  return {
    owned,
    rerolls,
    expedition,
    usage: usageOf(attempts),
    afterLoss: afterLossOf(attempts),
  }
}

export type GameplayStats = Awaited<ReturnType<typeof loadGameplay>>
