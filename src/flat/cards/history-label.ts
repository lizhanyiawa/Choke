// 卡牌流转历史的来源名（对应账本 ledger_entries.source，后端写入处见 apps/api/src 里的 recordLedger）
const HISTORY_SOURCE_LABEL: Record<string, string> = {
  "pack-open": "开包抽出",
  starter: "新手包获得",
  "hero-claim": "神秘问卷觉醒",
  "bind-osu": "绑定 osu! 补发",
  expedition: "远征获得",
  "mail-claim": "邮件领取",
  "mail-auto": "邮件到期自动领取",
  "supply-box": "补给箱获得",
  quest: "任务奖励",
  "sign-in": "签到奖励",
  shop: "商店购买",
  "market-buy": "市场购入",
  "market-sell": "市场售出",
  "market-tax": "市场挂牌税",
  "market-deposit": "市场挂牌押金",
  "market-deposit-refund": "市场押金退还",
  "market-bid-escrow": "求购押金托管",
  "market-bid-refund": "求购押金退还",
  "private-trade-in": "私下交易收入",
  "private-trade-out": "私下交易付出",
  "private-trade-tax": "私下交易手续费",
  "private-trade-escrow": "私下交易托管",
  "private-trade-refund": "私下交易退还",
  "exp-allocate": "经验池灌注",
  "feed-shards": "碎片投喂",
  "feed-cards": "卡牌投喂",
  breakthrough: "命座突破",
  foil: "精华镀闪",
  "foil-reroll": "重抽全息特效",
  fuse: "吞噬共鸣",
  resonance: "吞噬共鸣",
  "skill-reroll": "洗练技能",
  "sub-job-unlock": "解锁子职业",
  "mod-chip-upgrade": "芯片升级",
  "mod-chip-list": "芯片挂牌",
  "mod-chip-buy": "芯片购入",
  "mod-chip-sell": "芯片售出",
  "mod-chip-deposit-refund": "芯片押金退还",
  "plantation-bite": "种植园被咬扣款",
  dismantle: "分解销毁",
  "npc-recycle": "回收",
}

// 来源 key 未登记时按资源种类兜底，保证界面上不露出英文 raw key
const HISTORY_KIND_LABEL: Record<string, string> = {
  card: "卡牌",
  coins: "金币",
  pack: "卡包",
  item: "道具",
  exp: "经验",
  essence: "精华",
}

export function formatHistoryEntry(source: string, kind: string, delta: number): string {
  if (HISTORY_SOURCE_LABEL[source]) return HISTORY_SOURCE_LABEL[source]
  if (kind === "card" && delta > 0) return "获得卡牌"
  if (kind === "card" && delta < 0) return "移出卡牌"
  return `${HISTORY_KIND_LABEL[kind] ?? "资源"}变动 ${delta >= 0 ? `+${delta}` : delta}`
}
