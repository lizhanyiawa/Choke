import { useState } from "react"

import { playSfx } from "@/audio/sfx"
import { emailLogin, emailRegister, emailResetPassword } from "@/desk/session/api"
import { useEmailCode } from "@/desk/login/useEmailCode"
import { useT } from "@/i18n/messages"

export type EmailAuthMode = "login" | "register" | "reset"

/**
 * 邮箱登录 / 注册的状态和提交。桌面的 EmailAuthForm 和扁平登录页共用，只换界面。
 * 注册或未完成新手引导的账号跳到 `/home`（拟物桌面）；已完成引导的老号跳到 `/`。
 */
export function useEmailAuth() {
  const t = useT()
  const [mode, setMode] = useState<EmailAuthMode>("login")
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [username, setUsername] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  /** 每次出错加一，让错误条重新挂载、再抖一次 */
  const [errorSeq, setErrorSeq] = useState(0)
  const [code, setCode] = useState("")

  const fail = (message: string) => {
    setError(message)
    setErrorSeq((n) => n + 1)
  }
  const codeButton = useEmailCode(email, mode === "reset" ? "reset" : "register", fail)

  const switchMode = (next: EmailAuthMode) => {
    if (next === mode) return
    setMode(next)
    setCode("")
    setError(null)
  }

  const submit = async () => {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      const account =
        mode === "register"
          ? await emailRegister(email, password, code, username || undefined)
          : mode === "reset"
            ? await emailResetPassword(email, password, code)
            : await emailLogin(email, password)
      playSfx("success")
      window.location.href = account.onboarded ? "/" : "/home"
    } catch (reason) {
      playSfx("error")
      fail(reason instanceof Error ? reason.message : t("desk.login.loginFailed"))
    } finally {
      setBusy(false)
    }
  }

  return { mode, switchMode, email, setEmail, password, setPassword, username, setUsername, code, setCode, codeButton, busy, error, errorSeq, submit }
}
