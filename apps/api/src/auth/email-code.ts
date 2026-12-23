import { randomInt } from "node:crypto"

import { TxAbort } from "../tx"

export type CodePurpose = "register" | "bind" | "reset"

const TTL_MS = 10 * 60_000
const RESEND_MS = 60_000
const MAX_ATTEMPTS = 5

interface Entry {
  code: string
  sentAt: number
  expiresAt: number
  attempts: number
}

/** 进程内保存：重启即失效，让玩家重新获取就行。 */
const entries = new Map<string, Entry>()
const keyOf = (email: string, purpose: CodePurpose) => `${purpose}:${email}`

/** 距离可以重发还有多少秒 */
export function resendWait(email: string, purpose: CodePurpose): number {
  const entry = entries.get(keyOf(email, purpose))
  return entry ? Math.max(0, Math.ceil((entry.sentAt + RESEND_MS - Date.now()) / 1000)) : 0
}

export function createCode(email: string, purpose: CodePurpose): string {
  const now = Date.now()
  for (const [key, entry] of entries) if (entry.expiresAt <= now) entries.delete(key)
  const code = String(randomInt(1_000_000)).padStart(6, "0")
  entries.set(keyOf(email, purpose), { code, sentAt: now, expiresAt: now + TTL_MS, attempts: 0 })
  return code
}

/** 只校验不作废：后续写库成功了再调 clearCode，撞名之类的失败不用重新收信。 */
export function checkCode(email: string, purpose: CodePurpose, code: string | undefined): void {
  const key = keyOf(email, purpose)
  const entry = entries.get(key)
  if (!entry || entry.expiresAt <= Date.now()) {
    throw new TxAbort(400, "code_expired", "验证码已失效，请重新获取")
  }
  if (entry.code !== code?.trim()) {
    entry.attempts += 1
    if (entry.attempts >= MAX_ATTEMPTS) entries.delete(key)
    throw new TxAbort(400, "bad_code", "验证码不正确")
  }
}

export function clearCode(email: string, purpose: CodePurpose): void {
  entries.delete(keyOf(email, purpose))
}
