import { KIND_LABEL, kindOf } from "@/expedition/layout"
import type { MapNode } from "@choke/shared/expedition/content"
import { translate } from "@/i18n/messages"
import { getLocale } from "@/i18n/locale"

export function errorText(error: unknown): string {
  if (error instanceof Error) return error.message
  return translate(getLocale(), "desk.expedition.somethingWrong")
}

/** 离某个时刻还有多久，大白话：2 天 3 小时 / 5 小时 20 分 / 12 分钟 */
export function remainingText(iso: string, now = Date.now()): string {
  const ms = new Date(iso).getTime() - now
  if (!Number.isFinite(ms) || ms <= 0) return translate(getLocale(), "desk.expedition.ended")
  const minutes = Math.floor(ms / 60_000)
  const days = Math.floor(minutes / 1440)
  const hours = Math.floor((minutes % 1440) / 60)
  if (days > 0) return translate(getLocale(), "desk.expedition.daysHours", { days, hours })
  if (hours > 0) return translate(getLocale(), "desk.expedition.hoursMinutes", { hours, minutes: minutes % 60 })
  return translate(getLocale(), "desk.expedition.minutes", { minutes: Math.max(1, minutes) })
}

export const HOUR_MS = 3_600_000
export const endsWithinHour = (iso: string, now = Date.now()) => {
  const ms = new Date(iso).getTime() - now
  return ms > 0 && ms < HOUR_MS
}

export function titleOf(node: MapNode): string {
  return node.title ?? KIND_LABEL[kindOf(node)]
}

const ENEMY_TIER_LABEL: Record<string, string> = {
  get normal() {
    return translate(getLocale(), "desk.expedition.tierNormal2")
  },
  get elite() {
    return translate(getLocale(), "desk.expedition.tierElite")
  },
  get boss() {
    return translate(getLocale(), "desk.expedition.tierBoss")
  },
}

export function enemyTierLabel(tier: string): string {
  return ENEMY_TIER_LABEL[tier] ?? tier
}
