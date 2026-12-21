import { useEffect, useState } from "react"

import { createGuest } from "@/desk/session/api"
import { useT } from "@/i18n/messages"

/**
 * 游客入口：跳过 osu! OAuth，直接创建一个 guest-xxxx 账号进入桌面。
 * 用 POST：带副作用的 GET 会被预取 / 跨站导航触发，等于替访问者切换登录态。
 */
export function GuestLoginButton({
  className = "bk-btn",
  label,
  onBeforeStart,
  hideTitle = false,
}: {
  className?: string
  label?: string
  /** 返回 false 时拦截游客建号（例如未勾选隐私协议） */
  onBeforeStart?: () => boolean
  /** 登录页等场景由 HoverTip 提供提示，不使用原生 title */
  hideTitle?: boolean
}) {
  const t = useT()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // 从 bfcache 返回时页面状态是旧的：把「进入中」复位
  useEffect(() => {
    const reset = (event: PageTransitionEvent) => {
      if (event.persisted) {
        setBusy(false)
        setError(null)
      }
    }
    window.addEventListener("pageshow", reset)
    return () => window.removeEventListener("pageshow", reset)
  }, [])

  const start = async () => {
    if (busy) return
    if (onBeforeStart && !onBeforeStart()) return
    setBusy(true)
    setError(null)
    try {
      await createGuest()
      window.location.href = "/home"
    } catch (reason) {
      setBusy(false)
      setError(reason instanceof Error ? reason.message : t("guest.failed"))
    }
  }

  return (
    <button
      type="button"
      className={className}
      title={hideTitle ? undefined : (error ?? t("guest.hint"))}
      aria-disabled={busy || undefined}
      aria-busy={busy || undefined}
      style={busy ? { pointerEvents: "none", opacity: 0.7 } : undefined}
      onClick={() => void start()}
    >
      {busy ? t("guest.entering") : error ? t("guest.retry") : (label ?? t("guest.default"))}
    </button>
  )
}
