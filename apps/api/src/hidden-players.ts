import { and, desc, eq, inArray, or } from "drizzle-orm"

import { CARD_TYPES } from "./card-types"
import { db } from "./db/client"
import { cards, hiddenPlayers, type HiddenCardFields } from "./db/schema"
import type { Tx } from "./tx"

export const HIDDEN_CARD_NAME = "已隐藏玩家"

const MASK: HiddenCardFields = {
  name: HIDDEN_CARD_NAME,
  art: null,
  banner: null,
  profileUrl: null,
  country: null,
  globalRank: null,
  pp: null,
}

/** 公共卡和镜像卡；本体卡只属于本人，不处理 */
const cardsOf = (osuId: number) =>
  and(
    or(eq(cards.osuId, osuId), eq(cards.originOsuId, osuId)),
    inArray(cards.cardType, [CARD_TYPES.pool, CARD_TYPES.mirror]),
  )

async function mask(tx: Tx, osuId: number, originals: Record<string, HiddenCardFields>) {
  const rows = await tx.select().from(cards).where(cardsOf(osuId)).for("update")
  const next = { ...originals }
  for (const row of rows) {
    // 名字不是占位说明资料是新写进来的（首次隐藏，或登录 / 导入刷新过），以它为最新备份
    if (row.name !== HIDDEN_CARD_NAME) {
      const { name, art, banner, profileUrl, country, globalRank, pp } = row
      const old = next[row.id]
      // 刷新可能只写了一部分字段，空值不能盖掉旧备份
      next[row.id] = {
        name,
        art: art ?? old?.art ?? null,
        banner: banner ?? old?.banner ?? null,
        profileUrl: profileUrl ?? old?.profileUrl ?? null,
        country: country ?? old?.country ?? null,
        globalRank: globalRank ?? old?.globalRank ?? null,
        pp: pp ?? old?.pp ?? null,
      }
    }
    await tx.update(cards).set({ ...MASK, hidden: true }).where(eq(cards.id, row.id))
  }
  await tx.update(hiddenPlayers).set({ originals: next }).where(eq(hiddenPlayers.osuId, osuId))
  return rows.length
}

export async function hidePlayer(osuId: number, reason: string, adminId: string) {
  return db.transaction(async (tx) => {
    await tx.insert(hiddenPlayers).values({ osuId, reason, hiddenBy: adminId }).onConflictDoNothing()
    const [entry] = await tx.select().from(hiddenPlayers).where(eq(hiddenPlayers.osuId, osuId)).for("update")
    return { cards: await mask(tx, osuId, entry!.originals) }
  })
}

export async function unhidePlayer(osuId: number) {
  return db.transaction(async (tx) => {
    const [entry] = await tx.select().from(hiddenPlayers).where(eq(hiddenPlayers.osuId, osuId)).for("update")
    if (!entry) return null
    for (const [id, fields] of Object.entries(entry.originals)) {
      await tx.update(cards).set({ ...fields, hidden: false }).where(eq(cards.id, id))
    }
    await tx.update(cards).set({ hidden: false }).where(cardsOf(osuId))
    await tx.delete(hiddenPlayers).where(eq(hiddenPlayers.osuId, osuId))
    return { cards: Object.keys(entry.originals).length }
  })
}

/** 登录或导入改写卡牌资料后调用；不在隐藏名单里时什么都不做 */
export async function reapplyHidden(osuId: number) {
  await db.transaction(async (tx) => {
    const [entry] = await tx.select().from(hiddenPlayers).where(eq(hiddenPlayers.osuId, osuId)).for("update")
    if (entry) await mask(tx, osuId, entry.originals)
  })
}

export async function reapplyAllHidden() {
  const rows = await db.select({ osuId: hiddenPlayers.osuId }).from(hiddenPlayers)
  for (const { osuId } of rows) await reapplyHidden(osuId)
}

/** 本体卡按公共卡的名次决定品质上限，隐藏后要从备份里读 */
export async function hiddenOriginalOf(osuId: number, cardId: string): Promise<HiddenCardFields | null> {
  const [entry] = await db
    .select({ originals: hiddenPlayers.originals })
    .from(hiddenPlayers)
    .where(eq(hiddenPlayers.osuId, osuId))
    .limit(1)
  return entry?.originals[cardId] ?? null
}

export async function listHiddenPlayers() {
  const rows = await db.select().from(hiddenPlayers).orderBy(desc(hiddenPlayers.hiddenAt))
  return rows.map((row) => ({
    osuId: row.osuId,
    reason: row.reason,
    name: Object.values(row.originals)[0]?.name ?? null,
    cards: Object.keys(row.originals).length,
    hiddenAt: row.hiddenAt.toISOString(),
  }))
}
