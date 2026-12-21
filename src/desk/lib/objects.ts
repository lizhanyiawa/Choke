import { MARKET_ENABLED, PLANTATION_ENABLED } from "@choke/shared/feature-flags"
import type { PanelId } from "@/desk/lib/panels"
import { translate } from "@/i18n/messages"
import { getLocale } from "@/i18n/locale"

/**
 * 桌上的固定物件：各面板入口 + 发牌按钮 + 种植园盆栽（点开是整页 /plantation，不是面板）。
 * 邮件例外：只在顶栏，不摆物件，这里留着给窗口标题用。
 */
export type DeskObjectId = PanelId | "button" | "plantation"

export interface DeskObjectMeta {
  label: string
  sub: string
  /** 物件名，用在提示和无障碍标签里 */
  thing: string
  w: number
  h: number
  /** 默认位置：相对桌面宽高的比例 */
  x: number
  y: number
}

export const OBJECT_META: Record<DeskObjectId, DeskObjectMeta> = {
  album: { get label() {
    return translate(getLocale(), "desk.lib.albumLabel")
  }, sub: "COLLECTION", get thing() {
    return translate(getLocale(), "desk.lib.albumThing")
  }, w: 172, h: 214, x: 0.03, y: 0.07 },
  codex: { get label() {
    return translate(getLocale(), "desk.lib.codexLabel")
  }, sub: "CODEX", get thing() {
    return translate(getLocale(), "desk.lib.codexThing")
  }, w: 150, h: 196, x: 0.03, y: 0.05 },
  about: { get label() {
    return translate(getLocale(), "desk.lib.aboutLabel")
  }, sub: "ABOUT", get thing() {
    return translate(getLocale(), "desk.lib.aboutThing")
  }, w: 128, h: 128, x: 0.735, y: 0.06 },
  market: { get label() {
    return translate(getLocale(), "desk.lib.marketLabel")
  }, sub: "MARKET", get thing() {
    return translate(getLocale(), "desk.lib.marketThing")
  }, w: 156, h: 128, x: 0.825, y: 0.425 },
  backpack: { get label() {
    return translate(getLocale(), "desk.lib.backpackLabel")
  }, sub: "BACKPACK", get thing() {
    return translate(getLocale(), "desk.lib.backpackThing")
  }, w: 188, h: 140, x: 0.035, y: 0.61 },
  packs: { get label() {
    return translate(getLocale(), "desk.lib.packsLabel")
  }, sub: "GACHA", get thing() {
    return translate(getLocale(), "desk.lib.packsThing")
  }, w: 176, h: 150, x: 0.215, y: 0.64 },
  button: { get label() {
    return translate(getLocale(), "desk.lib.dealLabel")
  }, sub: "DEAL", get thing() {
    return translate(getLocale(), "desk.lib.dealThing")
  }, w: 124, h: 150, x: 0.39, y: 0.66 },
  deck: { get label() {
    return translate(getLocale(), "desk.lib.deckLabel")
  }, sub: "LINEUP", get thing() {
    return translate(getLocale(), "desk.lib.deckThing")
  }, w: 284, h: 118, x: 0.52, y: 0.46 },
  battle: { get label() {
    return translate(getLocale(), "desk.lib.battleLabel")
  }, sub: "EXPEDITION", get thing() {
    return translate(getLocale(), "desk.lib.battleThing")
  }, w: 236, h: 148, x: 0.745, y: 0.68 },
  quests: { get label() {
    return translate(getLocale(), "desk.lib.questsLabel")
  }, sub: "QUESTS", get thing() {
    return translate(getLocale(), "desk.lib.questsThing")
  }, w: 204, h: 156, x: 0.39, y: 0.07 },
  shop: { get label() {
    return translate(getLocale(), "desk.lib.shopLabel")
  }, sub: "SHOP", get thing() {
    return translate(getLocale(), "desk.lib.shopThing")
  }, w: 184, h: 150, x: 0.54, y: 0.685 },
  account: { get label() {
    return translate(getLocale(), "desk.lib.accountLabel")
  }, sub: "ACCOUNT", get thing() {
    return translate(getLocale(), "desk.lib.accountThing")
  }, w: 118, h: 176, x: 0.85, y: 0.05 },
  mail: { get label() {
    return translate(getLocale(), "desk.lib.mailLabel")
  }, sub: "MAIL", get thing() {
    return translate(getLocale(), "desk.lib.mailThing")
  }, w: 120, h: 160, x: 0.9, y: 0.5 },
  plantation: { get label() {
    return translate(getLocale(), "desk.lib.plantationLabel")
  }, sub: "PLANTATION", get thing() {
    return translate(getLocale(), "desk.lib.plantationThing")
  }, w: 150, h: 160, x: 0.58, y: 0.2 },
}

export const OBJECT_ORDER: DeskObjectId[] = [
  "album",
  "deck",
  "backpack",
  "packs",
  "battle",
  ...(MARKET_ENABLED ? (["market"] as const) : []),
  "account",
  "quests",
  "shop",
  "button",
  ...(PLANTATION_ENABLED ? (["plantation"] as const) : []),
]
