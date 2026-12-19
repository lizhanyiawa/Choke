/**
 * 本地开发手操测试账号准备脚本（仅限本地开发库使用，不修改任何游戏玩法逻辑）。
 *
 * 用法：
 *   pnpm --filter @choke/api exec tsx scripts/dev-playtest-seed.ts          # 重置/创建 fresh + endgame 两个账号
 *   pnpm --filter @choke/api exec tsx scripts/dev-playtest-seed.ts fresh    # 仅重置纯白板新手号（从序章开荒）
 *   pnpm --filter @choke/api exec tsx scripts/dev-playtest-seed.ts endgame  # 仅重置满编后期号（空降 Ch4~Ch8 / 周常 / 独奏）
 *
 * 登录后在浏览器控制台执行输出中的 `document.cookie = "choke_session=...; path=/"` 并刷新页面即可。
 */
import { and, eq, inArray, sql } from "drizzle-orm"

import { makeSession, type OsuMe } from "../src/auth/osu"
import { CARD_TYPES } from "../src/card-types"
import { db } from "../src/db/client"
import {
  bestiary,
  cards,
  deckSlots,
  decks,
  expeditions,
  heroResonance,
  mapClears,
  questProgress,
  userCards,
  userPacks,
  users,
} from "../src/db/schema"
import { grantCard, grantHeroCard } from "../src/gacha/open"
import { heroCardDef } from "../src/hero"

type PresetMode = "fresh" | "endgame" | "all"

const FRESH_USER_ID = "dev-fresh"
const ENDGAME_USER_ID = "dev-endgame"
const ENDGAME_HERO_OSU_ID = 90000001
const STORY_MAPS = [
  "story-prologue",
  "story-ch1",
  "story-ch2",
  "story-ch3",
  "story-ch4",
  "story-ch5",
  "story-ch6",
  "story-ch7",
  "story-ch8",
] as const

const JOBS = ["tank", "warrior", "mage", "support"] as const
const RESONANCE_ATTRS = ["ATK", "DEF", "CRIT", "SPD"] as const

async function clearUserProgress(userId: string) {
  await db.delete(expeditions).where(eq(expeditions.userId, userId))
  await db.delete(mapClears).where(eq(mapClears.userId, userId))
  await db.delete(deckSlots).where(eq(deckSlots.userId, userId))
  await db.delete(decks).where(eq(decks.userId, userId))
  await db.delete(heroResonance).where(eq(heroResonance.userId, userId))
  await db.delete(userCards).where(eq(userCards.userId, userId))
  await db.delete(userPacks).where(eq(userPacks.userId, userId))
  await db.delete(questProgress).where(eq(questProgress.userId, userId))
  await db.delete(bestiary).where(eq(bestiary.userId, userId))
}

async function seedFresh() {
  await db
    .insert(users)
    .values({
      id: FRESH_USER_ID,
      username: "手操新手号",
      onboarded: false,
      tutorialDone: false,
      tutorialStep: "idle",
      playerLevel: 1,
      playerExp: 0,
      coins: 100,
      expPool: 0,
      essence: 0,
    })
    .onConflictDoUpdate({
      target: users.id,
      set: {
        username: "手操新手号",
        onboarded: false,
        tutorialDone: false,
        tutorialStep: "idle",
        playerLevel: 1,
        playerExp: 0,
        coins: 100,
        expPool: 0,
        essence: 0,
      },
    })

  await clearUserProgress(FRESH_USER_ID)
  return makeSession(FRESH_USER_ID)
}

async function seedEndgame() {
  await db
    .insert(users)
    .values({
      id: ENDGAME_USER_ID,
      username: "手操满编号",
      onboarded: true,
      tutorialDone: true,
      tutorialStep: "done",
      playerLevel: 60,
      playerExp: 0,
      coins: 500000,
      expPool: 5000000,
      essence: 5000,
    })
    .onConflictDoUpdate({
      target: users.id,
      set: {
        username: "手操满编号",
        onboarded: true,
        tutorialDone: true,
        tutorialStep: "done",
        playerLevel: 60,
        playerExp: 0,
        coins: 500000,
        expPool: 5000000,
        essence: 5000,
      },
    })

  await clearUserProgress(ENDGAME_USER_ID)

  // 1. 解锁全部主线章节（序章 + Ch1~Ch8）
  await db.insert(mapClears).values(
    STORY_MAPS.map((mapId) => ({
      userId: ENDGAME_USER_ID,
      mapId,
      bestStars: 3,
      bestObjectives: 3,
      clears: 1,
    })),
  )

  // 2. 创建并授予高练 12 命 80 级本体卡 + 12 槽共鸣（总 +600 bp = +6%）
  const syntheticMe: OsuMe = {
    id: ENDGAME_HERO_OSU_ID,
    username: "PlaytestHero",
    country_code: "CN",
    avatar_url: "",
    follower_count: 500,
    statistics: { pp: 12000 },
    cover: null,
  }
  const heroDef = heroCardDef(syntheticMe, {
    no: 1,
    total: 1,
    globalRank: 500,
    pp: "12000",
    rarity: "L",
  })
  await db
    .insert(cards)
    .values({
      ...heroDef,
      cardType: CARD_TYPES.hero,
    })
    .onConflictDoUpdate({
      target: cards.id,
      set: {
        name: heroDef.name,
        rarity: heroDef.rarity,
        job: heroDef.job,
        cardType: CARD_TYPES.hero,
      },
    })

  const heroGrant = await grantHeroCard(ENDGAME_USER_ID, heroDef.id)
  await db
    .update(userCards)
    .set({ level: 80, constellation: 12, exp: 0 })
    .where(eq(userCards.id, heroGrant.userCardId))

  await db.insert(heroResonance).values(
    Array.from({ length: 12 }, (_, idx) => ({
      userId: ENDGAME_USER_ID,
      sourceCardId: `mirror-dev-${idx + 1}`,
      attribute: RESONANCE_ATTRS[idx % RESONANCE_ATTRS.length]!,
      valueBp: 50,
      slot: idx + 1,
    })),
  )

  // 3. 发放多职业满练 Epic 80 + Legend 80 卡池（样本库不足时回退任意 pool 卡）
  const granted: { id: number; job: string; rarity: string }[] = [
    { id: heroGrant.userCardId, job: heroDef.job, rarity: heroDef.rarity },
  ]

  for (const job of JOBS) {
    for (const rarity of ["L", "E"] as const) {
      const rows = await db
        .select({ id: cards.id, job: cards.job, rarity: cards.rarity })
        .from(cards)
        .where(and(eq(cards.cardType, CARD_TYPES.pool), eq(cards.job, job), eq(cards.rarity, rarity)))
        .orderBy(sql`random()`)
        .limit(4)

      for (const row of rows) {
        const g = await db.transaction((tx) => grantCard(tx, { userId: ENDGAME_USER_ID, cardId: row.id }))
        await db
          .update(userCards)
          .set({ level: 80, constellation: 6, exp: 0 })
          .where(eq(userCards.id, g.userCardId))
        granted.push({ id: g.userCardId, job: row.job, rarity: row.rarity })
      }
    }
  }

  // 若当前仅导入了 7 张示例卡导致 E/L 不足 7 张，从任意 pool 卡补齐到至少 7 张
  if (granted.length < 7) {
    const fallback = await db
      .select({ id: cards.id, job: cards.job, rarity: cards.rarity })
      .from(cards)
      .where(inArray(cards.cardType, [CARD_TYPES.pool]))
      .orderBy(sql`random()`)
      .limit(7 - granted.length)
    for (const row of fallback) {
      const g = await db.transaction((tx) => grantCard(tx, { userId: ENDGAME_USER_ID, cardId: row.id }))
      await db
        .update(userCards)
        .set({ level: 80, constellation: 6, exp: 0 })
        .where(eq(userCards.id, g.userCardId))
      granted.push({ id: g.userCardId, job: row.job, rarity: row.rarity })
    }
  }

  // 4. 自动组好 7 人主卡组（优先包含本体卡 + 四职业各至少 1 张 + Legend 优先）
  const picked: typeof granted = [granted[0]!]
  const coveredJobs = new Set<string>([granted[0]!.job])
  const rest = granted.slice(1).sort((a, b) => (a.rarity === b.rarity ? 0 : a.rarity === "L" ? -1 : 1))
  for (const g of rest) {
    if (picked.length >= 7) break
    if (!coveredJobs.has(g.job)) {
      coveredJobs.add(g.job)
      picked.push(g)
    }
  }
  for (const g of rest) {
    if (picked.length >= 7) break
    if (!picked.includes(g)) picked.push(g)
  }

  await db.insert(decks).values({ userId: ENDGAME_USER_ID, name: "满编测试组" })
  await db
    .insert(deckSlots)
    .values(picked.map((g, i) => ({ userId: ENDGAME_USER_ID, slot: i + 1, userCardId: g.id })))

  return { session: makeSession(ENDGAME_USER_ID), cardCount: granted.length, deckSize: picked.length }
}

const arg = (process.argv[2] ?? "all").toLowerCase()
const mode: PresetMode = arg === "fresh" || arg === "endgame" ? arg : "all"

if (mode === "fresh" || mode === "all") {
  const session = await seedFresh()
  console.log(`\n[fresh] 纯白板新手号 (${FRESH_USER_ID}) 已就绪：`)
  console.log(`  document.cookie = "choke_session=${session}; path=/"`)
}

if (mode === "endgame" || mode === "all") {
  const res = await seedEndgame()
  console.log(`\n[endgame] 满编后期号 (${ENDGAME_USER_ID}) 已就绪（发卡 ${res.cardCount} 张，主卡组 ${res.deckSize} 人，Ch1~Ch8 全解锁，本体 Lv80 12命）：`)
  console.log(`  document.cookie = "choke_session=${res.session}; path=/"`)
}

process.exit(0)
