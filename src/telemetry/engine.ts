import { useEffect } from "react"

import {
  normalizeTelemetryPage,
  sanitizeTelemetryEvent,
  sanitizeTelemetryMeta,
  TELEMETRY_BATCH_MAX,
  TELEMETRY_DURATION_MAX_MS,
  type TelemetryEventInput,
  type TelemetryMeta,
  type TelemetryUiMode,
} from "@choke/shared/telemetry"

import { subscribeRoute } from "@/flat/router"

import { readTelemetryOptOut, subscribeTelemetryOptOut } from "./optout"

/**
 * 匿名 UI 遥测采集：页面浏览 / 停留时长 / 关键点击 / 漏斗步骤，攒在内存里批量上报。
 *
 * 隐私约定（和服务端 routes/telemetry.ts 对应）：
 * - 只带一个 sessionStorage 里的随机会话 id，关掉标签页就作废；不带账号、邮箱、osu! id。
 * - fetch 不带 cookie（credentials: "omit"）；sendBeacon 浏览器会自带同源 cookie，但服务端不读。
 * - 退出开关见 optout.ts：一旦退出，立刻清空队列、不再记录任何东西。
 *
 * 停留时长：只累计页面在前台（visibilityState === "visible"）的时间；切到后台时把这一段报掉，
 * 所以同一次浏览可能有好几条 page_dwell，加起来才是总时长。
 */

const ENDPOINT = "/api/telemetry/events"
const SESSION_KEY = "choke.telemetry_sid"
const FLUSH_MS = 10_000
const FLUSH_AT = 20
/** 断网时队列别无限长 */
const QUEUE_MAX = 200
/** 管理后台和开发工具页不统计 */
const EXCLUDED_PAGE = /^\/(admin|card-editor|[a-z]+-lab)(\/|$)/

interface Slot {
  page: string
  mode: TelemetryUiMode
  /** 已经看过、还没报出去的毫秒数 */
  acc: number
  /** 这段前台时间从什么时候开始；页面在后台时是 null */
  since: number | null
}

let started = false
let queue: TelemetryEventInput[] = []
let flushTimer: number | null = null
let slot: Slot | null = null
let memorySid: string | null = null
/** 地址对应的页面，和桌面上开着的面板；退出统计期间也记着，重新开启时接上 */
let routePage: string | null = null
let deskPanel: string | null = null

const enabled = () => started && !readTelemetryOptOut()
const clock = () => performance.now()
const isVisible = () => document.visibilityState === "visible"
const currentUiMode = (): TelemetryUiMode =>
  document.documentElement.classList.contains("flat-ui") || window.location.pathname.startsWith("/login")
    ? "flat"
    : "desk"

function newSessionId(): string {
  if (typeof crypto !== "undefined") {
    if (typeof crypto.randomUUID === "function") return crypto.randomUUID()
    if (typeof crypto.getRandomValues === "function") {
      const bytes = crypto.getRandomValues(new Uint8Array(16))
      return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("")
    }
  }
  return Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16)).join("")
}

/** 每个标签页一个随机 id；sessionStorage 读写不了就只在这次页面里用内存里的 */
function sessionId(): string {
  try {
    let sid = sessionStorage.getItem(SESSION_KEY)
    if (!sid) {
      sid = newSessionId()
      sessionStorage.setItem(SESSION_KEY, sid)
    }
    return sid
  } catch {
    memorySid ??= newSessionId()
    return memorySid
  }
}

function clearFlushTimer() {
  if (flushTimer !== null) window.clearTimeout(flushTimer)
  flushTimer = null
}

function send(sid: string, events: TelemetryEventInput[], beacon: boolean) {
  const body = JSON.stringify({ sessionId: sid, events })
  if (beacon && typeof navigator.sendBeacon === "function") {
    if (navigator.sendBeacon(ENDPOINT, new Blob([body], { type: "application/json" }))) return
  }
  fetch(ENDPOINT, {
    method: "POST",
    credentials: "omit",
    keepalive: true,
    headers: { "Content-Type": "application/json" },
    body,
  }).catch(() => {
    /* 统计丢一批无所谓，不重试 */
  })
}

/** 把队列报出去；页面要关或切后台时用 sendBeacon（浏览器会尽量发完） */
function flush(beacon = false) {
  clearFlushTimer()
  const batch = queue
  queue = []
  if (!enabled() || batch.length === 0) return
  const sid = sessionId()
  for (let i = 0; i < batch.length; i += TELEMETRY_BATCH_MAX) {
    send(sid, batch.slice(i, i + TELEMETRY_BATCH_MAX), beacon)
  }
}

function enqueue(raw: TelemetryEventInput) {
  if (!enabled()) return
  // 和服务端同一套清洗：不合格的在这里就丢，不浪费请求
  const event = sanitizeTelemetryEvent(raw)
  if (!event) return
  queue.push(event)
  if (queue.length > QUEUE_MAX) queue.shift()
  if (queue.length >= FLUSH_AT) flush()
  else if (flushTimer === null) flushTimer = window.setTimeout(() => flush(), FLUSH_MS)
}

/** 把当前这一段前台时间结算进 acc */
function settle(at: number) {
  if (!slot || slot.since === null) return
  slot.acc += Math.max(0, at - slot.since)
  slot.since = null
}

/** 把攒着的停留时间报成事件（超过 1 小时的拆成几条） */
function emitDwell(at: number) {
  if (!slot) return
  settle(at)
  while (slot.acc >= 1) {
    const ms = Math.min(Math.round(slot.acc), TELEMETRY_DURATION_MAX_MS)
    slot.acc -= ms
    enqueue({ type: "page_dwell", page: slot.page, durationMs: ms, uiMode: slot.mode })
  }
  slot.acc = 0
}

/** 路由页面和桌面面板合成「现在在看哪一页」：开着面板时算面板（桌面本身不重复计时） */
function refreshPage() {
  if (!enabled()) return
  const shown = deskPanel ? `/home/${deskPanel}` : routePage
  if (slot?.page === shown) return
  if (slot) {
    emitDwell(clock())
    slot = null
  }
  if (shown === null) return
  const mode = currentUiMode()
  slot = { page: shown, mode, acc: 0, since: isVisible() ? clock() : null }
  enqueue({ type: "page_view", page: shown, uiMode: mode })
}

const toShown = (path: string) => {
  const page = normalizeTelemetryPage(path)
  return EXCLUDED_PAGE.test(page) ? null : page
}

const currentPage = () => slot?.page ?? toShown(window.location.pathname) ?? "/"

/** 手动记一次点击；多数按钮直接挂 data-telemetry 就行（见 startTelemetry 里的全局监听） */
export function trackClick(target: string, meta?: TelemetryMeta) {
  if (!enabled()) return
  enqueue({ type: "ui_click", page: currentPage(), target, uiMode: currentUiMode(), meta })
}

/** 记一个漏斗步骤，比如「点开包 → 开包成功」里的每一步 */
export function trackFunnel(step: string, meta?: TelemetryMeta) {
  if (!enabled()) return
  enqueue({ type: "funnel_step", page: currentPage(), target: step, uiMode: currentUiMode(), meta })
}

/** data-telemetry-meta="pool=starter,rarity=ssr" → { pool, rarity }；只有白名单键和短标识会留下 */
function readMeta(text: string | null): TelemetryMeta | undefined {
  if (!text) return undefined
  const raw: Record<string, string> = {}
  for (const part of text.split(",")) {
    const [key, value] = part.split("=")
    if (key && value) raw[key.trim()] = value.trim()
  }
  return sanitizeTelemetryMeta(raw)
}

function onLeave() {
  emitDwell(clock())
  flush(true)
}

function onResume() {
  if (slot && slot.since === null) slot.since = clock()
}

function onOptOutChange() {
  if (readTelemetryOptOut()) {
    clearFlushTimer()
    queue = []
    slot = null
    return
  }
  // 重新开启：把现在看着的页面当作新进入的页面
  refreshPage()
}

function syncRoute() {
  routePage = toShown(window.location.pathname)
  refreshPage()
}

/** 启动采集；重复调用无效。开关在 optout.ts，退出后什么都不记 */
export function startTelemetry() {
  if (started || typeof window === "undefined") return
  started = true

  document.addEventListener("visibilitychange", () => (isVisible() ? onResume() : onLeave()))
  window.addEventListener("pagehide", onLeave)
  // 从后退缓存里恢复时 visibilitychange 不一定触发
  window.addEventListener("pageshow", () => isVisible() && onResume())
  document.addEventListener(
    "click",
    (event) => {
      if (!enabled() || !(event.target instanceof Element)) return
      const el = event.target.closest("[data-telemetry]")
      const target = el?.getAttribute("data-telemetry")
      if (el && target) trackClick(target, readMeta(el.getAttribute("data-telemetry-meta")))
    },
    // 捕获阶段：按钮自己 stopPropagation 也照样记得到
    true,
  )

  subscribeTelemetryOptOut(onOptOutChange)
  subscribeRoute(syncRoute)
  syncRoute()
}

/** 桌面开关面板：开着面板时，停留和浏览记在面板名下（卡册、市场……）；两个面板同时开以 book 为准 */
export function useDeskPanelTelemetry(book: string | null, shelf: string | null) {
  const panel = book ?? shelf
  useEffect(() => {
    deskPanel = panel
    refreshPage()
  }, [panel])
  useEffect(
    () => () => {
      deskPanel = null
      refreshPage()
    },
    [],
  )
}
