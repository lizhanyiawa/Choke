import { z } from "zod"

/** 耗时到这个毫秒数的请求算慢请求，归到异常日志 */
export const SLOW_REQUEST_MS = 1000

export const LOG_RETENTION_OPTIONS = [1, 3, 7, 14, 30, 90, 180] as const
export const LOG_CLEANUP_EVERY_OPTIONS = [1, 3, 7, 14, 30] as const

export const logSettingsSchema = z.object({
  normalDays: z.number().int().min(1).max(180),
  issueDays: z.number().int().min(1).max(180),
  /** 每隔几天清一次 */
  everyDays: z.number().int().min(1).max(30),
  /** 几点清（北京时间） */
  hour: z.number().int().min(0).max(23),
})
export type LogSettings = z.infer<typeof logSettingsSchema>

/** 后台展示的一条异常记录 */
export type LogIssue = {
  time: number
  level: number
  message: string
  method?: string
  url?: string
  status?: number
  ms?: number
  userId?: string
  error?: string
}

export const LOG_SETTINGS_DEFAULT: LogSettings = { normalDays: 7, issueDays: 30, everyDays: 1, hour: 4 }
