import { useEffect, useState } from "react"

import { playSfx } from "@/audio/sfx"
import { sendEmailCode, type EmailCodePurpose } from "@/desk/session/api"
import { useT } from "@/i18n/messages"

/** 「获取验证码」按钮的状态：发送中、60 秒冷却。登录页和账号面板共用。 */
export function useEmailCode(email: string, purpose: EmailCodePurpose, onError: (message: string) => void) {
  const t = useT()
  const [sending, setSending] = useState(false)
  const [wait, setWait] = useState(0)

  useEffect(() => {
    if (wait <= 0) return
    const timer = window.setTimeout(() => setWait((n) => n - 1), 1000)
    return () => window.clearTimeout(timer)
  }, [wait])

  const send = async () => {
    if (sending || wait > 0) return
    setSending(true)
    try {
      await sendEmailCode(email.trim(), purpose)
      playSfx("success")
      setWait(60)
    } catch (reason) {
      playSfx("error")
      onError(reason instanceof Error ? reason.message : t("email.codeFailed"))
    } finally {
      setSending(false)
    }
  }

  return {
    send,
    disabled: sending || wait > 0 || !email.includes("@"),
    label: wait > 0 ? t("email.codeWait", { seconds: wait }) : sending ? t("email.codeSending") : t("email.codeSend"),
  }
}
