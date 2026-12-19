import type { Locale } from "./locale"

/**
 * 商店货架的英文版。商品名和说明来自 content/shop.json（只有中文），这里按 id 对照；
 * 没有对照的 id 原样显示服务端给的中文。
 */
const SHOP_EN: Record<string, { name: string; summary: string }> = {
  "shard-box-low": {
    name: "Low-Tier Shard Blind Box",
    summary: "Spend idle COMMON shards and a few coins to draw UNCOMMON / RARE / EPIC shards at random, with a small chance at LEGENDARY / MYTHIC shards",
  },
  "shard-box-high": {
    name: "High-Tier Shard Gamble Box",
    summary: "Spend EPIC shards and coins to chase high-rarity shards. Guaranteed at least 4 LEGENDARY shards, with a chance at PRISMATIC shards",
  },
  "shard-l-pity": {
    name: "Limited LEGENDARY Shard Pack",
    summary: "Exchange a fixed amount for 2 LEGENDARY shards each week (2 per week), a steady way to fill breakthrough and skill-reroll gaps",
  },
  "daily-exp-pouch": {
    name: "Daily EXP Pouch",
    summary: "Daily limited exchange for 1,500 EXP Pool to speed up leveling your main squad",
  },
  "daily-bulk-bundle": {
    name: "Daily Supply Pack Bundle",
    summary: "Stock up on 20 Supply Packs every day for cheap fodder and COMMON / UNCOMMON / RARE shards",
  },
  "daily-normal-pack": {
    name: "Daily Normal Pack",
    summary: "Daily discounted Normal Pack for steady card pool expansion",
  },
  "daily-shard-uc-pack": {
    name: "Daily UNCOMMON Shard Pack",
    summary: "Convert surplus COMMON shards and coins into 12 UNCOMMON shards every day",
  },
  "daily-shard-r-pack": {
    name: "Daily RARE Shard Pack",
    summary: "Convert surplus UNCOMMON shards and coins into 8 RARE shards every day",
  },
  "weekly-exp-crate": {
    name: "Weekly EXP Crate",
    summary: "Bulk weekly supply of 8,000 EXP Pool for breakthrough and high-level training",
  },
  "weekly-golden-pack": {
    name: "Weekly Golden Pack",
    summary: "Weekly Golden Pack with elevated RARE / EPIC rates",
  },
  "weekly-radiant-pack": {
    name: "Weekly Radiant Pack",
    summary: "Weekly Radiant Pack with high LEGENDARY / MYTHIC rates",
  },
  "weekly-essence-vial": {
    name: "Weekly Foil Essence Vial",
    summary: "Refine EPIC shards and coins into 15 Foil Essence each week for foiling and holo rerolls",
  },
}

export function shopName(id: string, zh: string, locale: Locale): string {
  return locale === "en" && SHOP_EN[id] ? SHOP_EN[id].name : zh
}

export function shopSummary(id: string, zh: string, locale: Locale): string {
  return locale === "en" && SHOP_EN[id] ? SHOP_EN[id].summary : zh
}
