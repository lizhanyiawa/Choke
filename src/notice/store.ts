import { useSyncExternalStore } from "react"

import { CURRENT_VERSION, latestEntry, PINNED_NOTICES } from "./changelogData"

/**
 * 公告的已读状态：按账号存在本机 localStorage，不进服务端。
 * lastSeenChangelogVersion 记「看过哪一版」，seenNoticeIds 记「看过哪几条置顶公告」。
 */
const KEY_PREFIX = "choke.notice.seen."

interface Seen {
  lastSeenChangelogVersion: string | null
  seenNoticeIds: string[]
}

export type NoticeMode = "full" | "digest"

const EMPTY: Seen = { lastSeenChangelogVersion: null, seenNoticeIds: [] }
const cache = new Map<string, Seen>()
const listeners = new Set<() => void>()
let revision = 0
let openMode: NoticeMode | null = null

function emit() {
  revision += 1
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

function load(ownerId: string): Seen {
  try {
    const raw = localStorage.getItem(KEY_PREFIX + ownerId)
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<Seen>
      return {
        lastSeenChangelogVersion:
          typeof parsed.lastSeenChangelogVersion === "string" ? parsed.lastSeenChangelogVersion : null,
        seenNoticeIds: Array.isArray(parsed.seenNoticeIds)
          ? parsed.seenNoticeIds.filter((id): id is string => typeof id === "string")
          : [],
      }
    }
  } catch {
    /* 读不到就当没看过 */
  }
  return EMPTY
}

function seenOf(ownerId: string | null): Seen {
  if (!ownerId) return EMPTY
  let seen = cache.get(ownerId)
  if (!seen) {
    seen = load(ownerId)
    cache.set(ownerId, seen)
  }
  return seen
}

/** 看过最新一版和全部置顶公告，之后红点消失、同一版本不再自动弹 */
export function markNoticesSeen(ownerId: string | null) {
  if (!ownerId) return
  const next: Seen = {
    lastSeenChangelogVersion: CURRENT_VERSION,
    seenNoticeIds: PINNED_NOTICES.map((notice) => notice.noticeId),
  }
  cache.set(ownerId, next)
  try {
    localStorage.setItem(KEY_PREFIX + ownerId, JSON.stringify(next))
  } catch {
    /* 写不进去（隐私模式等）：这次页面里按内存里的算 */
  }
  emit()
}

function hasUnread(seen: Seen) {
  if (seen.lastSeenChangelogVersion !== CURRENT_VERSION) return true
  return PINNED_NOTICES.some((notice) => !seen.seenNoticeIds.includes(notice.noticeId))
}

/** 进首页要不要自动弹一次版本速览 */
function shouldAutoPopup(seen: Seen) {
  return seen.lastSeenChangelogVersion !== CURRENT_VERSION && latestEntry()?.popupOnUpdate === true
}

/** 打开公告弹窗；打开完整列表时顺手清掉未读，速览要等关掉才算看过 */
export function openNotice(mode: NoticeMode, ownerId: string | null) {
  openMode = mode
  if (mode === "full" && ownerId) markNoticesSeen(ownerId)
  else emit()
}

export function closeNotice(ownerId: string | null) {
  openMode = null
  if (ownerId) markNoticesSeen(ownerId)
  else emit()
}

export function useNoticeState(ownerId: string | null) {
  useSyncExternalStore(subscribe, () => revision)
  const mode = useSyncExternalStore(
    subscribe,
    () => openMode,
    () => null
  )
  const seen = seenOf(ownerId)
  return { mode, unread: ownerId ? hasUnread(seen) : false, autoPopup: ownerId ? shouldAutoPopup(seen) : false }
}
