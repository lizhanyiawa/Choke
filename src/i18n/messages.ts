import { useCallback } from "react"

import { useLocale, type Locale } from "./locale"
import { auth } from "./sections/auth"
import { battle } from "./sections/battle"
import { cards } from "./sections/cards"
import { common } from "./sections/common"
import { daily } from "./sections/daily"
import { desk } from "./sections/desk"
import { expedition } from "./sections/expedition"
import { flatHome } from "./sections/flatHome"
import { inventory } from "./sections/inventory"
import { market } from "./sections/market"
import { pack } from "./sections/pack"
import { shop } from "./sections/shop"
import { topbar } from "./sections/topbar"
import { tutorial } from "./sections/tutorial"
import type { MessageEntry } from "./sections/types"

/**
 * 界面文案词典入口。真正的文案不在这里，在 `./sections/*.ts`：每个文件管一块界面，
 * 文件顶部有目录，每条是 "key": { zh, en }，中英文紧挨着改。
 *
 *   common     通用按钮、状态、错误提示，游戏通用词（元素 / 职业 / 阶位）
 *   auth       欢迎页、登录页
 *   topbar     顶栏、设置与头像菜单、导航、公告入口
 *   flatHome   扁平首页大厅
 *   daily      任务、签到、osu! 每日谱面、成就
 *   cards      卡册、图鉴、预设队
 *   inventory  背包、补给箱
 *   pack       卡包库、开包
 *   shop       商店
 *   market     市场
 *   expedition 出征准备、地图、途中、结算、群聊
 *   battle     战斗提示与错误
 *   tutorial   新手引导全流程（台词、按钮、邀请函、解锁提示）；script.json 只存 textKey
 *   desk       拟物桌面的全部界面与交互文案
 *
 * 不在这里的内容词典（按 content/*.json 里的 id 对照英文，结构已经清晰，保持独立文件）：
 *   maps.ts / nodes.ts / pools.ts  远征地图、地图节点、卡池的英文名称与简介
 *   quests.ts / shop.ts / supply.ts  任务与成就、商店商品、补给箱的英文名称与说明
 *   skills.ts / rarity.ts  技能名、稀有度全称
 *   labels.ts  把元素 / 职业 / 稀有度等枚举映射到本文件的 key
 *   stories.ts + stories-en/*.json  剧情对白英文
 *
 * 中文是基准。带变量用 {name} 占位，调用时传 t("key", { name })。
 * 两种语言必须写同样的占位符。`scripts/i18n-check.mjs` 会检查成对、重复 key 和占位符。
 */
const SECTIONS = {
  common,
  auth,
  topbar,
  flatHome,
  daily,
  cards,
  inventory,
  pack,
  shop,
  market,
  expedition,
  battle,
  tutorial,
  desk,
}

type AllSections = typeof common &
  typeof auth &
  typeof topbar &
  typeof flatHome &
  typeof daily &
  typeof cards &
  typeof inventory &
  typeof pack &
  typeof shop &
  typeof market &
  typeof expedition &
  typeof battle &
  typeof tutorial &
  typeof desk

export type MessageKey = keyof AllSections

/** 把各分区拆成按语言分开的两张表；同一个 key 出现在两个分区里直接抛错，避免悄悄覆盖 */
function mergeSections(sections: Record<string, Record<string, MessageEntry>>) {
  const zh: Record<string, string> = {}
  const en: Record<string, string> = {}
  const owner = new Map<string, string>()
  for (const [name, dict] of Object.entries(sections)) {
    for (const [key, entry] of Object.entries(dict)) {
      const first = owner.get(key)
      if (first) throw new Error(`[i18n] 重复的 key "${key}"：分区 ${first} 和 ${name} 都定义了它`)
      owner.set(key, name)
      zh[key] = entry.zh
      en[key] = entry.en
    }
  }
  return {
    zh: zh as Record<MessageKey, string>,
    en: en as Partial<Record<MessageKey, string>>,
  }
}

const { zh, en } = mergeSections(SECTIONS)

const DICTS: Record<Locale, Partial<Record<MessageKey, string>>> = { zh, en }

export function translate(locale: Locale, key: MessageKey, vars?: Record<string, string | number>): string {
  const template = DICTS[locale][key] ?? zh[key]
  if (!vars) return template
  return template.replace(/\{(\w+)\}/g, (_, name: string) => String(vars[name] ?? `{${name}}`))
}

/** 组件里用：返回绑定当前语言的翻译函数，切换语言时组件会重新渲染 */
export function useT() {
  const locale = useLocale()
  return useCallback(
    (key: MessageKey, vars?: Record<string, string | number>) => translate(locale, key, vars),
    [locale],
  )
}
