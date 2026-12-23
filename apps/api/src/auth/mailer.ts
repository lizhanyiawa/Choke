import { TxAbort } from "../tx"
import type { CodePurpose } from "./email-code"
import { IS_PRODUCTION } from "./env"

const SUBJECTS: Record<CodePurpose, string> = {
  register: "注册验证码",
  bind: "绑定邮箱验证码",
  reset: "重置密码验证码",
}

const unavailable = () => new TxAbort(503, "mail_unavailable", "验证码邮件发送失败，请稍后再试")

/**
 * 用 Resend 发验证码。开发环境总会把验证码打印在控制台，发信失败也能继续调试；
 * 还没有发信域名时，Resend 的测试发件地址只能寄到自己的 Resend 账号邮箱。
 */
export async function sendCodeMail(to: string, purpose: CodePurpose, code: string): Promise<void> {
  // 测试脚本会读到 .env 里的真密钥，这里挡住，不真的发信
  if (process.env.PG_DATA_DIR?.trim() || process.env.NODE_ENV === "test") return
  if (!IS_PRODUCTION) console.info(`[mail] ${to} 的${SUBJECTS[purpose]}：${code}`)

  const apiKey = process.env.RESEND_API_KEY?.trim()
  const from = process.env.MAIL_FROM?.trim() || (IS_PRODUCTION ? "" : "Choke! <onboarding@resend.dev>")
  if (!apiKey || !from) {
    if (IS_PRODUCTION) throw unavailable()
    return
  }

  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from,
        to,
        subject: `Choke! ${SUBJECTS[purpose]}`,
        text: `你的${SUBJECTS[purpose]}是 ${code}，10 分钟内有效。\n如果不是你本人操作，忽略这封邮件即可。`,
      }),
      signal: AbortSignal.timeout(10_000),
    })
    if (!response.ok) throw new Error(`Resend ${response.status}: ${await response.text()}`)
  } catch (error) {
    console.warn("[mail] 发信失败", error instanceof Error ? error.message : error)
    if (IS_PRODUCTION) throw unavailable()
  }
}
