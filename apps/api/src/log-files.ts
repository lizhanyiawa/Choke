import { appendFileSync, mkdirSync } from "node:fs"
import { appendFile, open, readdir, stat, unlink } from "node:fs/promises"
import path from "node:path"
import { fileURLToPath } from "node:url"

import type { LogIssue, LogSettings } from "@choke/shared/log-settings"

export const LOG_DIR = process.env.LOG_DIR?.trim() || fileURLToPath(new URL("../.data/logs", import.meta.url))

const FLUSH_MS = 1000
const DAY_MS = 24 * 60 * 60_000
const FILE_NAME = /^(normal|issue)-(\d{4}-\d{2}-\d{2})\.log$/

type Kind = "normal" | "issue"

/** 按北京时间切天，和后台看板一致 */
function beijing(now: number) {
  const iso = new Date(now + 8 * 60 * 60_000).toISOString()
  return { day: iso.slice(0, 10), hour: Number(iso.slice(11, 13)) }
}

/** 异常：5xx、慢请求，以及请求记录以外的警告（中断的请求、后台任务失败等）。普通 4xx 算正常 */
export function logKind(line: string): Kind {
  try {
    const rec = JSON.parse(line) as { level?: number; status?: number; slow?: boolean }
    const level = rec.level ?? 30
    return level >= 50 || rec.slow || (level >= 40 && rec.status === undefined) ? "issue" : "normal"
  } catch {
    return "issue"
  }
}

/** 攒一秒写一次盘 */
export function createLogWriter(dir: string = LOG_DIR, now: () => number = Date.now) {
  const pending = new Map<string, string>()
  let timer: NodeJS.Timeout | undefined
  let queue = Promise.resolve()
  let failed = false

  const report = (error: unknown) => {
    if (!failed) console.error("[log] 日志文件写入失败", error)
    failed = true
  }

  const take = () => {
    clearTimeout(timer)
    timer = undefined
    const batch = [...pending]
    pending.clear()
    if (batch.length) mkdirSync(dir, { recursive: true })
    return batch
  }

  const flush = () => {
    queue = queue
      .then(async () => {
        for (const [name, text] of take()) await appendFile(path.join(dir, name), text)
      })
      .catch(report)
    return queue
  }

  return {
    write(line: string): Kind {
      const kind = logKind(line)
      const name = `${kind}-${beijing(now()).day}.log`
      pending.set(name, (pending.get(name) ?? "") + line)
      timer ??= setTimeout(() => void flush(), FLUSH_MS).unref()
      return kind
    },
    flush,
    /** 进程退出前用 */
    flushSync() {
      try {
        for (const [name, text] of take()) appendFileSync(path.join(dir, name), text)
      } catch (error) {
        report(error)
      }
    },
  }
}

async function listLogFiles(dir: string) {
  const names = await readdir(dir).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return [] as string[]
    throw error
  })
  return names.flatMap((name) => {
    const match = FILE_NAME.exec(name)
    return match ? [{ name, kind: match[1] as Kind, day: match[2]! }] : []
  })
}

const TAIL_BYTES = 512 * 1024

async function readTail(file: string) {
  const handle = await open(file, "r")
  try {
    const { size } = await handle.stat()
    const start = Math.max(0, size - TAIL_BYTES)
    const buffer = Buffer.alloc(size - start)
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, start)
    const lines = buffer.toString("utf8", 0, bytesRead).split("\n")
    // 从中间开始读的话，第一行是半截
    return start > 0 ? lines.slice(1) : lines
  } finally {
    await handle.close()
  }
}

function toIssue(rec: Record<string, unknown>): LogIssue {
  const text = (value: unknown) => (typeof value === "string" ? value : undefined)
  const number = (value: unknown) => (typeof value === "number" ? value : undefined)
  const err = rec.err as { message?: string; stack?: string } | undefined
  return {
    time: number(rec.time) ?? 0,
    level: number(rec.level) ?? 30,
    message: text(rec.msg) ?? "",
    method: text(rec.method),
    url: text(rec.url),
    status: number(rec.status),
    ms: number(rec.ms),
    userId: text(rec.userId),
    error: err?.stack ?? err?.message,
  }
}

/** 最新的异常记录，新的在前。同一个请求的报错堆栈并到它的请求记录上。不带 IP */
export async function recentIssues(limit: number, dir: string = LOG_DIR): Promise<LogIssue[]> {
  const files = (await listLogFiles(dir)).filter((file) => file.kind === "issue").sort((a, b) => b.day.localeCompare(a.day))
  const result: LogIssue[] = []
  for (const file of files) {
    const errors = new Map<unknown, LogIssue>()
    const items: LogIssue[] = []
    for (const line of await readTail(path.join(dir, file.name))) {
      let rec: Record<string, unknown>
      try {
        rec = JSON.parse(line) as Record<string, unknown>
      } catch {
        continue
      }
      const item = toIssue(rec)
      if (rec.reqId !== undefined && item.url === undefined && item.error) {
        errors.set(rec.reqId, item)
      } else {
        const failure = item.url === undefined ? undefined : errors.get(rec.reqId)
        if (failure) {
          item.error = failure.error
          errors.delete(rec.reqId)
        }
        items.push(item)
      }
    }
    result.push(...[...items, ...errors.values()].sort((a, b) => b.time - a.time))
    if (result.length >= limit) break
  }
  return result.slice(0, limit)
}

export async function logUsage(dir: string = LOG_DIR) {
  const usage = { normal: { files: 0, bytes: 0 }, issue: { files: 0, bytes: 0 } }
  for (const file of await listLogFiles(dir)) {
    usage[file.kind].files += 1
    usage[file.kind].bytes += (await stat(path.join(dir, file.name))).size
  }
  return usage
}

/** 删掉超过保留天数的日志文件（保留天数含今天），返回删了几个 */
export async function purgeLogFiles(settings: LogSettings, dir: string = LOG_DIR, now: number = Date.now()) {
  const oldest = (days: number) => beijing(now - (days - 1) * DAY_MS).day
  const keepFrom = { normal: oldest(settings.normalDays), issue: oldest(settings.issueDays) }
  let removed = 0
  for (const file of await listLogFiles(dir)) {
    if (file.day >= keepFrom[file.kind]) continue
    await unlink(path.join(dir, file.name))
    removed += 1
  }
  return removed
}

/** 到了设定的钟点，且离上次清理满了设定的天数 */
export function cleanupDue(settings: LogSettings, lastRun: number, now: number = Date.now()) {
  const today = beijing(now)
  const elapsed = (Date.parse(today.day) - Date.parse(beijing(lastRun).day)) / DAY_MS
  return today.hour >= settings.hour && elapsed >= settings.everyDays
}
