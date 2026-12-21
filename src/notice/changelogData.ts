/**
 * 公告与更新日志的唯一数据源：扁平顶栏的「公告」、实体桌面的 CHOKE STAFF 工牌读的是同一份。
 * 发新版本：把新版本放到 CHANGELOG 最前面，同时改 CURRENT_VERSION；
 * 要在玩家进首页时自动弹一次速览，就把那一版的 popupOnUpdate 设成 true。
 */

export type ChangeType = "new" | "adjust" | "fix"

export interface PinnedNotice {
  /** 已读记录按它认；改内容但想让人再看到一次，就换一个 id */
  noticeId: string
  urgent: boolean
  title: string
  lines: readonly string[]
}

export interface ChangelogEntry {
  version: string
  /** YYYY-MM-DD */
  date: string
  /** 玩家第一次进首页时是否自动弹一次这一版的速览 */
  popupOnUpdate: boolean
  changes: readonly { type: ChangeType; text: string }[]
}

export const CURRENT_VERSION = "0.1.0"

export type HighlightTone = "pink" | "gold" | "cyan"

/**
 * 轻量关键词高亮：公告和日志的正文里只要出现这里的词，渲染时就自动上色，正文本身保持纯文本好写。
 * pink 放数量和奖励，gold 放规则上的好消息，cyan 放「不会损失什么」。长的词写在前后都行，渲染时按长度优先匹配。
 */
export const HIGHLIGHTS: readonly { word: string; tone: HighlightTone }[] = [
  { word: "45 个卡包", tone: "pink" },
  { word: "没有体力限制", tone: "gold" },
  { word: "取消体力", tone: "gold" },
  { word: "照发已锁定节点的奖励", tone: "gold" },
  { word: "撤退照发奖励", tone: "gold" },
  { word: "不扣任何东西", tone: "cyan" },
  { word: "不再扣任何东西", tone: "cyan" },
]

export interface TextPiece {
  text: string
  tone?: HighlightTone
}

const HIGHLIGHT_TONE = new Map(HIGHLIGHTS.map((item) => [item.word, item.tone]))
const HIGHLIGHT_RE = HIGHLIGHTS.length
  ? new RegExp(
      `(${[...HIGHLIGHTS]
        .sort((a, b) => b.word.length - a.word.length)
        .map((item) => item.word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
        .join("|")})`
    )
  : null

/** 把一段文字按 HIGHLIGHTS 切成「普通 / 高亮」若干片 */
export function splitHighlights(text: string): TextPiece[] {
  if (!HIGHLIGHT_RE) return [{ text }]
  return text
    .split(HIGHLIGHT_RE)
    .filter(Boolean)
    .map((piece) => ({ text: piece, tone: HIGHLIGHT_TONE.get(piece) }))
}

/** 置顶公告，紧急的排在前面（同级按这里的先后） */
export const PINNED_NOTICES: readonly PinnedNotice[] = [
  {
    noticeId: "season-open-2026-12",
    urgent: false,
    title: "赛场通告：开局规则说明",
    lines: [
      "新玩家开局直接拿到 45 个卡包，开完就能组出第一副卡组。",
      "远征没有体力限制，进图不扣任何东西，想打几局打几局。",
      "中途撤退也会照发已锁定节点的奖励，放心撤。",
    ],
  },
]

/** 版本日志，新的在前 */
export const CHANGELOG: readonly ChangelogEntry[] = [
  {
    version: "0.1.0",
    date: "2026-12-21",
    popupOnUpdate: true,
    changes: [
      { type: "new", text: "开局赠送 45 个卡包，进场就能开包组卡组。" },
      { type: "new", text: "远征地图改成分叉路线：左边好打、右边难，走哪条路自己选。" },
      { type: "new", text: "顶栏新增「公告」，公告和更新日志都在这里看。" },
      { type: "adjust", text: "远征取消体力，进图不再扣任何东西。" },
      { type: "adjust", text: "撤退照发奖励：中途撤退时，已锁定节点的奖励照常发放。" },
      { type: "adjust", text: "设置菜单把背景装饰的几条滑块收进「大厅背景微调」，默认收起。" },
      { type: "fix", text: "玩家公开编号统一显示为四位，例如 #0001。" },
    ],
  },
]

/** 当前版本对应的那条日志；找不到时退回最新一条 */
export function latestEntry(): ChangelogEntry | null {
  return CHANGELOG.find((entry) => entry.version === CURRENT_VERSION) ?? CHANGELOG[0] ?? null
}

/** 紧急的排前面，其余保持原顺序 */
export function sortedNotices(): PinnedNotice[] {
  return [...PINNED_NOTICES].sort((a, b) => Number(b.urgent) - Number(a.urgent))
}
