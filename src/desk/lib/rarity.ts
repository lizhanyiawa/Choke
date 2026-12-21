import type { PackPool, Rarity } from "@/desk/lib/types"
import { translate } from "@/i18n/messages"
import { getLocale } from "@/i18n/locale"

/** 跟卡框线条一致：石墨 / 翡翠 / 钢蓝 / 紫 / 金 / 宝石红 / 镭射（单色场合用近白色） */
export const RARITY_COLOR: Record<Rarity, string> = {
  C: "#9A9AA0",
  UC: "#5FA679",
  R: "#5D8CC4",
  E: "#9B74DA",
  L: "#D8B24E",
  Mythic: "#E0485E",
  Prismatic: "#F4F4F6",
}

/** 稀有度短名：筛选按钮这类挤的地方用，完整名放 title / 读屏 */
export const RARITY_SHORT: Record<Rarity, string> = {
  C: "C",
  UC: "UC",
  R: "R",
  E: "E",
  L: "L",
  Mythic: "M",
  Prismatic: "P",
}

/** UI 侧的卡池展示信息。权重/保底/每包张数由 API 的 GET /config 提供。 */
export interface PoolMeta {
  label: string
  short: string
  color: string
}

export const POOL_META: Record<PackPool, PoolMeta> = {
  normal: { get label() {
    return translate(getLocale(), "desk.lib.poolNormalLabel")
  }, get short() {
    return translate(getLocale(), "desk.lib.poolNormalShort")
  }, color: "#E5484D" },
  bulk: { get label() {
    return translate(getLocale(), "desk.lib.poolBulkLabel")
  }, get short() {
    return translate(getLocale(), "desk.lib.poolBulkShort")
  }, color: "#8A8F98" },
  golden: { get label() {
    return translate(getLocale(), "desk.lib.poolGoldenLabel")
  }, get short() {
    return translate(getLocale(), "desk.lib.poolGoldenShort")
  }, color: "#FFC24B" },
  radiant: { get label() {
    return translate(getLocale(), "desk.lib.poolRadiantLabel")
  }, get short() {
    return translate(getLocale(), "desk.lib.poolRadiantShort")
  }, color: "#B98CFF" },
  sky: { get label() {
    return translate(getLocale(), "desk.lib.poolSkyLabel")
  }, get short() {
    return translate(getLocale(), "desk.lib.poolSkyShort")
  }, color: "#21E985" },
  prism: { get label() {
    return translate(getLocale(), "desk.lib.poolPrismLabel")
  }, get short() {
    return translate(getLocale(), "desk.lib.poolPrismShort")
  }, color: "#F4F4F6" },
  starter: { get label() {
    return translate(getLocale(), "desk.lib.poolStarterLabel")
  }, get short() {
    return translate(getLocale(), "desk.lib.poolStarterShort")
  }, color: "#d9488a" },
}

/** 活动包：库存为 0 时不显示，也不进常驻卡池选择。和服务端 EVENT_PACKS 对应。 */
export const EVENT_POOLS: readonly PackPool[] = ["starter"]

export const POOL_ORDER: PackPool[] = [
  "normal",
  "golden",
  "radiant",
  "sky",
  "prism",
  "bulk",
]
