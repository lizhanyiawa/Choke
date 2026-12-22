import { z } from "zod"

/**
 * 匿名 UI 遥测：前后端共用的事件格式与清洗规则。
 * 只描述「哪个页面、点了哪个按钮、停留多久」，不含任何账号信息；
 * 服务端对每条事件再清洗一遍，前端传什么都不会原样落库。
 */
export const TELEMETRY_EVENT_TYPES = ["page_view", "page_dwell", "ui_click", "funnel_step"] as const
export type TelemetryEventType = (typeof TELEMETRY_EVENT_TYPES)[number]

export const TELEMETRY_UI_MODES = ["flat", "desk"] as const
export type TelemetryUiMode = (typeof TELEMETRY_UI_MODES)[number]

/** 一次上报最多多少条 */
export const TELEMETRY_BATCH_MAX = 50
/** 单条停留时长上限：1 小时 */
export const TELEMETRY_DURATION_MAX_MS = 3_600_000
export const TELEMETRY_PAGE_MAX = 64
export const TELEMETRY_TARGET_MAX = 64
/** 数据保留天数的默认值；管理员可以在后台改 */
export const TELEMETRY_RETENTION_DAYS = 30
/** 后台可设的上限，隐私说明里写的也是这个数 */
export const TELEMETRY_RETENTION_MAX_DAYS = 180
export const TELEMETRY_RETENTION_OPTIONS = [7, 14, 30, 60, 90, TELEMETRY_RETENTION_MAX_DAYS] as const
export const telemetryRetentionSchema = z.number().int().min(1).max(TELEMETRY_RETENTION_MAX_DAYS)

/** meta 只收这几个键，值只能是短标识（卡包 id、稀有度 id、筛选项……），不收自由文本 */
export const TELEMETRY_META_KEYS = ["pool", "rarity", "filter", "tab", "map", "result"] as const
export type TelemetryMetaKey = (typeof TELEMETRY_META_KEYS)[number]
export type TelemetryMeta = Partial<Record<TelemetryMetaKey, string>>
export const TELEMETRY_META_VALUE_MAX = 32

const PAGE_RE = /^\/[a-z0-9/:_-]*$/
const TARGET_RE = /^[a-z0-9][a-z0-9._:-]*$/
const META_VALUE_RE = /^[a-z0-9][a-z0-9_.-]*$/
const SESSION_RE = /^[A-Za-z0-9-]{16,64}$/
const UUID_SEGMENT_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const PLAIN_SEGMENT_RE = /^[a-z][a-z0-9_-]{0,23}$/

/** 一条清洗后的事件，字段和 telemetry_events 一一对应 */
export interface TelemetryEventInput {
  type: TelemetryEventType
  page: string
  target?: string
  durationMs?: number
  uiMode: TelemetryUiMode
  meta?: TelemetryMeta
}

export const telemetryBatchSchema = z.object({
  sessionId: z.string().regex(SESSION_RE),
  events: z.array(z.unknown()).min(1).max(TELEMETRY_BATCH_MAX),
})

/**
 * 把地址规范成页面标识：去掉查询串和锚点、小写、去尾斜杠，
 * 卡牌 uuid、纯数字、过长或带怪字符的段一律换成 `:id`，所以 /cards/<uuid> 统一记成 /cards/:id。
 */
export function normalizeTelemetryPage(pathname: string): string {
  const bare = (pathname.split(/[?#]/, 1)[0] ?? "").toLowerCase().replace(/\/{2,}/g, "/").replace(/\/+$/, "")
  if (!bare) return "/"
  const segments = bare
    .split("/")
    .slice(1)
    .map((segment) => (UUID_SEGMENT_RE.test(segment) || !PLAIN_SEGMENT_RE.test(segment) ? ":id" : segment))
  return `/${segments.join("/")}`.slice(0, TELEMETRY_PAGE_MAX)
}

/** meta 只保留白名单键、合法短标识的值；一个都不剩返回 undefined */
export function sanitizeTelemetryMeta(raw: unknown): TelemetryMeta | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined
  const out: TelemetryMeta = {}
  for (const key of TELEMETRY_META_KEYS) {
    const value = (raw as Record<string, unknown>)[key]
    if (typeof value !== "string") continue
    const clipped = value.trim().toLowerCase().slice(0, TELEMETRY_META_VALUE_MAX)
    if (META_VALUE_RE.test(clipped)) out[key] = clipped
  }
  return Object.keys(out).length > 0 ? out : undefined
}

const asText = (value: unknown, max: number): string | undefined =>
  typeof value === "string" ? value.trim().slice(0, max) : undefined

/** 清洗单条事件；不合格返回 null（整批里坏的丢掉，好的照收） */
export function sanitizeTelemetryEvent(raw: unknown): TelemetryEventInput | null {
  if (!raw || typeof raw !== "object") return null
  const item = raw as Record<string, unknown>

  const type = TELEMETRY_EVENT_TYPES.find((each) => each === item.type)
  const uiMode = TELEMETRY_UI_MODES.find((each) => each === item.uiMode)
  if (!type || !uiMode) return null

  const page = asText(item.page, TELEMETRY_PAGE_MAX)
  if (!page || !PAGE_RE.test(page)) return null

  const event: TelemetryEventInput = { type, page, uiMode }

  if (type === "page_dwell") {
    const duration = item.durationMs
    if (typeof duration !== "number" || !Number.isFinite(duration)) return null
    const ms = Math.round(duration)
    if (ms < 0 || ms > TELEMETRY_DURATION_MAX_MS) return null
    event.durationMs = ms
  }

  if (type === "ui_click" || type === "funnel_step") {
    const target = asText(item.target, TELEMETRY_TARGET_MAX)
    if (!target || !TARGET_RE.test(target)) return null
    event.target = target
    const meta = sanitizeTelemetryMeta(item.meta)
    if (meta) event.meta = meta
  }

  return event
}
