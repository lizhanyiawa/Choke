/**
 * 邀请函：召唤事件 + 本地桌面摆设记忆（拆过没有、放在哪、收没收进抽屉），按账号隔离。
 * 「扔不掉的邀请函」成就完全由服务端记账（隐藏成就 ach-hidden-2），只在玩家扔出信封时上报。
 */

/** 背包等处请求把邀请函从桌面底边重新弹出来 */
export const INVITE_OPEN_EVENT = "choke:invite-open"

const OPENED_KEY_PREFIX = "choke.invite.opened"
const POS_KEY_PREFIX = "choke.invite.pos"
const STOWED_KEY_PREFIX = "choke.invite.stowed"

function scopedKey(prefix: string, userId?: string | null) {
  return `${prefix}.${userId || "guest"}`
}

export function readInviteOpened(userId?: string | null) {
  return localStorage.getItem(scopedKey(OPENED_KEY_PREFIX, userId)) === "1"
}

export function markInviteOpened(userId?: string | null) {
  localStorage.setItem(scopedKey(OPENED_KEY_PREFIX, userId), "1")
}

/** 信封左上角在桌面里的位置，按桌面宽高的比例存 */
export function readInvitePos(userId?: string | null): { x: number; y: number } | null {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(scopedKey(POS_KEY_PREFIX, userId)) ?? "null")
    if (
      value &&
      typeof value === "object" &&
      "x" in value &&
      "y" in value &&
      typeof value.x === "number" &&
      typeof value.y === "number" &&
      Number.isFinite(value.x) &&
      Number.isFinite(value.y)
    ) {
      return { x: value.x, y: value.y }
    }
  } catch {
    // 坏数据当没存过
  }
  return null
}

export function saveInvitePos(userId: string | null | undefined, pos: { x: number; y: number } | null) {
  const key = scopedKey(POS_KEY_PREFIX, userId)
  if (pos) localStorage.setItem(key, JSON.stringify(pos))
  else localStorage.removeItem(key)
}

/** 信收在桌沿的抽屉里：收着时不再从底边自动弹出。没手动改过时按 defaultStowed（毕业后默认收在抽屉） */
export function readInviteStowed(userId?: string | null, defaultStowed = false) {
  const raw = localStorage.getItem(scopedKey(STOWED_KEY_PREFIX, userId))
  if (raw === "1") return true
  if (raw === "0") return false
  return defaultStowed
}

export function saveInviteStowed(userId: string | null | undefined, stowed: boolean) {
  localStorage.setItem(scopedKey(STOWED_KEY_PREFIX, userId), stowed ? "1" : "0")
}
