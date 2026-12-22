import assert from "node:assert/strict"
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"

import { cleanupDue, createLogWriter, logKind, logUsage, purgeLogFiles } from "../src/log-files"

const line = (value: object) => `${JSON.stringify(value)}\n`

assert.equal(logKind(line({ level: 30, status: 200 })), "normal")
assert.equal(logKind(line({ level: 40, status: 401 })), "normal")
assert.equal(logKind(line({ level: 40, status: 200, slow: true })), "issue")
assert.equal(logKind(line({ level: 50, status: 500 })), "issue")
assert.equal(logKind(line({ level: 40, aborted: true })), "issue")
console.log("  ok  正常和异常分类")

const dir = mkdtempSync(path.join(tmpdir(), "choke-log-"))
try {
  // 北京时间 2026-12-22 04:00
  const now = Date.parse("2026-12-21T20:00:00Z")
  const writer = createLogWriter(dir, () => now)
  writer.write(line({ level: 30 }))
  writer.write(line({ level: 50 }))
  await writer.flush()
  assert.deepEqual(readdirSync(dir).sort(), ["issue-2026-12-22.log", "normal-2026-12-22.log"])
  console.log("  ok  按北京时间分天、分类写文件")

  for (const name of ["normal-2026-12-15.log", "normal-2026-12-16.log", "issue-2026-12-15.log", "keep.txt"]) {
    writeFileSync(path.join(dir, name), "x")
  }
  assert.equal(await purgeLogFiles({ normalDays: 7, issueDays: 30, everyDays: 1, hour: 4 }, dir, now), 1)
  assert.equal(readdirSync(dir).includes("normal-2026-12-15.log"), false)
  assert.equal((await logUsage(dir)).issue.files, 2)
  console.log("  ok  两类日志按各自的天数清理，不动别的文件")

  const settings = { normalDays: 7, issueDays: 30, everyDays: 3, hour: 4 }
  assert.equal(cleanupDue(settings, now - 3 * 86_400_000, now), true)
  assert.equal(cleanupDue(settings, now - 2 * 86_400_000, now), false)
  assert.equal(cleanupDue(settings, now - 3 * 86_400_000, now - 3_600_000), false)
  console.log("  ok  按频次和钟点触发清理")
} finally {
  rmSync(dir, { recursive: true, force: true })
}
