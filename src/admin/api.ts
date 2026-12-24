import type { ReportContextLine, ReportView } from "@choke/shared/chat"
import type { LogIssue, LogSettings } from "@choke/shared/log-settings"
import type { MailAttachment, MailAudience, MailKind } from "@choke/shared/mail"

import { request } from "@/desk/session/api"

export interface AdminUserRow {
  id: string
  username: string
  publicId: number
  level: number
  isAdmin?: boolean
  isSuperAdmin?: boolean
}

export interface AdminBatch {
  id: number
  adminId: string
  audience: MailAudience
  recipientCount: number
  kind: MailKind
  title: string
  body: string
  attachment: MailAttachment | null
  createdAt: string
}

export interface AdminMailPayload {
  audience: MailAudience
  kind: MailKind
  title: string
  body: string
  attachment: MailAttachment | null
  confirmCount?: number
}

const json = (body: unknown): RequestInit => ({
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
})

export function searchUsers(q: string): Promise<{ users: AdminUserRow[] }> {
  return request(`/api/admin/users?q=${encodeURIComponent(q)}`)
}

export function previewAudience(
  audience: MailAudience,
): Promise<{ recipients: number; sample: { id: string; username: string }[] }> {
  return request("/api/admin/mails/preview", json({ audience }))
}

export function sendAdminMail(payload: AdminMailPayload): Promise<{ batchId: number; recipients: number }> {
  return request("/api/admin/mails", json(payload))
}

export function sendDevMail(payload: {
  kind?: MailKind
  title: string
  body?: string
  attachment?: MailAttachment | null
}): Promise<{ id: number }> {
  return request("/api/dev/mails", json(payload))
}

export function fetchBatches(): Promise<{ batches: AdminBatch[] }> {
  return request("/api/admin/mail-batches")
}

export function fetchAdmins(): Promise<{ superAdminOsuIds: number[]; admins: AdminUserRow[] }> {
  return request("/api/admin/admins")
}

export function setUserAdmin(userId: string, isAdmin: boolean): Promise<{ user: AdminUserRow }> {
  return request("/api/admin/admins", json({ userId, isAdmin }))
}

// ───────────── 聊天举报与禁言 ─────────────

export type ReportStatusFilter = "open" | "dismissed" | "actioned" | "all"

export interface ReportPage {
  reports: ReportView[]
  total: number
  /** 待处理的总数，不受筛选影响 */
  open: number
  page: number
  pageSize: number
}

export interface ReportContext {
  kind: "channel" | "dm"
  lines: ReportContextLine[]
}

export interface ResolvePayload {
  deleteMessage: boolean
  muteMinutes?: number
  muteReason: string
  note: string
}

export interface MuteRow {
  user: { publicId: number; username: string } | null
  mutedBy: string | null
  until: string
  reason: string
}

export function fetchReports(
  status: ReportStatusFilter,
  page: number,
  signal?: AbortSignal,
): Promise<ReportPage> {
  return request(`/api/admin/chat/reports?status=${status}&page=${page}&pageSize=20`, { signal })
}

export function fetchReportContext(id: number, before = 30, after = 30): Promise<ReportContext> {
  return request(`/api/admin/chat/reports/${id}/context?before=${before}&after=${after}`)
}

export function dismissReport(id: number, note: string): Promise<{ handled: number }> {
  return request(`/api/admin/chat/reports/${id}/dismiss`, json({ note }))
}

export function resolveReport(id: number, payload: ResolvePayload): Promise<{ handled: number; action: string }> {
  return request(`/api/admin/chat/reports/${id}/resolve`, json(payload))
}

export function fetchMutes(signal?: AbortSignal): Promise<{ mutes: MuteRow[] }> {
  return request("/api/admin/chat/mutes", { signal })
}

export function muteUser(publicId: number, minutes: number, reason: string): Promise<{ until: string }> {
  return request(`/api/admin/chat/mutes/${publicId}`, json({ minutes, reason }))
}

export function unmuteUser(publicId: number): Promise<unknown> {
  return request(`/api/admin/chat/mutes/${publicId}`, { method: "DELETE" })
}

export function deleteChannelMessage(id: number): Promise<{ id: number }> {
  return request(`/api/admin/chat/messages/${id}`, { method: "DELETE" })
}

// ───────────── 数据监控 ─────────────

export type TelemetryRange = "24h" | "7d" | "30d"
export type EconomyKind = "coins" | "essence" | "expPool" | "pack" | "item"

export interface OnlinePoint {
  /** 毫秒时间戳 */
  t: number
  online: number
  ws: number
}

export interface RarityStat {
  rarity: string
  actual: number
  actualRate: number
  theoryRate: number | null
  deviation: number | null
  z: number | null
}

export interface PoolStat {
  pool: string
  name: string
  openings: number
  sampleCards: number
  guaranteed: number
  rarities: RarityStat[]
  mirror: { actual: number; actualRate: number; theoryRate: number | null; deviation: number | null; z: number | null }
}

export interface EconomySource {
  source: string
  label: string
  inflow: number
  outflow: number
  net: number
  entries: number
}

export interface EconomyKindStat {
  inflow: number
  outflow: number
  net: number
  entries: number
  daily: { t: string; inflow: number; outflow: number }[]
  sources: EconomySource[]
}

export interface TelemetryOverview {
  range: TelemetryRange
  generatedAt: string
  since: string
  online: {
    now: { online: number; ws: number; windowMs: number }
    resolution: "5m" | "1h"
    series: OnlinePoint[]
    windowPeak: number
    allTimePeak: { online: number; ws: number; at: string } | null
    users: {
      total: number
      newInRange: number
      active24h: number
      active7d: number
      loginMix: { osu: number; email: number; guest: number }
    }
  }
  gacha: { rarityOrder: string[]; pools: PoolStat[] }
  economy: {
    bucket: "hour" | "day"
    accounts: number
    stock: Record<EconomyKind, number>
    stockPerUser: Record<EconomyKind, number>
    kinds: Record<EconomyKind, EconomyKindStat>
  }
  telemetry: {
    totals: { events: number; sessions: number }
    uiModes: { mode: string; events: number; sessions: number }[]
    pages: {
      page: string
      views: number
      sessions: number
      dwellEvents: number
      avgMs: number
      maxMs: number
      totalMs: number
      perViewMs: number
    }[]
    clicks: { target: string; clicks: number; sessions: number }[]
    funnels: { id: string; label: string; steps: { label: string; sessions: number }[] }[]
  }
  gameplay: GameplayStats
}

export interface GameplayStats {
  owned: {
    rarities: {
      rarity: string
      cards: number
      owners: number
      avgLevel: number
      avgConstellation: number
      maxLevel: number
      maxConstellation: number
    }[]
    heroConstellations: { constellation: number; players: number }[]
  }
  rerolls: { times: number; players: number; cards: number }
  expedition: {
    maps: {
      mapId: string
      name: string
      runs: number
      players: number
      cleared: number
      early: number
      abandoned: number
      expired: number
      open: number
    }[]
    battles: {
      mapName: string
      nodeId: string
      enemy: string
      attempts: number
      players: number
      winRate: number
      avgStars: number | null
    }[]
  }
  usage: {
    cardPicks: number
    rarities: { rarity: string; picks: number; share: number; avgLevel: number; avgConstellation: number }[]
    distinctSkills: number
    skills: { id: string; name: string; picks: number; winRate: number }[]
  }
  afterLoss: {
    losses: number
    followed: number
    swapped: number
    rerolled: number
    trained: number
    rarerTeam: number
    unchanged: number
    wonNext: number
  }
}

export interface HiddenPlayerRow {
  osuId: number
  reason: string
  name: string | null
  cards: number
  hiddenAt: string
}

export function fetchHiddenPlayers(): Promise<{ players: HiddenPlayerRow[] }> {
  return request("/api/admin/hidden-players")
}

export function hidePlayer(osuId: number, reason: string): Promise<{ cards: number }> {
  return request("/api/admin/hidden-players", json({ osuId, reason }))
}

export function unhidePlayer(osuId: number): Promise<{ cards: number }> {
  return request(`/api/admin/hidden-players/${osuId}`, { method: "DELETE" })
}

export function fetchTelemetryOverview(range: TelemetryRange, signal?: AbortSignal): Promise<TelemetryOverview> {
  return request(`/api/admin/telemetry/overview?range=${range}`, { signal })
}

export function cleanupTelemetry(): Promise<{ removed: number; retentionDays: number }> {
  return request("/api/admin/telemetry/cleanup", { method: "POST" })
}

export function fetchTelemetrySettings(signal?: AbortSignal): Promise<{ retentionDays: number }> {
  return request("/api/admin/telemetry/settings", { signal })
}

export function saveTelemetrySettings(retentionDays: number): Promise<{ removed: number; retentionDays: number }> {
  return request("/api/admin/telemetry/settings", json({ retentionDays }))
}

export type LogState = {
  settings: LogSettings
  usage: Record<"normal" | "issue", { files: number; bytes: number }>
}

export function fetchLogSettings(signal?: AbortSignal): Promise<LogState> {
  return request("/api/admin/logs/settings", { signal })
}

export function fetchLogIssues(signal?: AbortSignal): Promise<{ issues: LogIssue[] }> {
  return request("/api/admin/logs/issues", { signal })
}

export function saveLogSettings(settings: LogSettings): Promise<LogState & { removed: number }> {
  return request("/api/admin/logs/settings", json(settings))
}
