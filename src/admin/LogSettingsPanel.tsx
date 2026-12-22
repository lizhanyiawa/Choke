import { useEffect, useState } from "react"

import { LOG_CLEANUP_EVERY_OPTIONS, LOG_RETENTION_OPTIONS, SLOW_REQUEST_MS, type LogSettings } from "@choke/shared/log-settings"

import { fetchLogSettings, saveLogSettings, type LogState } from "./api"
import { LogIssueList } from "./LogIssueList"

const size = (bytes: number) => (bytes < 1024 * 1024 ? `${Math.ceil(bytes / 1024)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`)

const HOURS = Array.from({ length: 24 }, (_, hour) => hour)

const FIELDS: { key: keyof LogSettings; label: string; options: readonly number[]; text: (value: number) => string }[] = [
  { key: "normalDays", label: "正常记录保存", options: LOG_RETENTION_OPTIONS, text: (days) => `${days} 天` },
  { key: "issueDays", label: "异常记录保存", options: LOG_RETENTION_OPTIONS, text: (days) => `${days} 天` },
  { key: "everyDays", label: "清理频次", options: LOG_CLEANUP_EVERY_OPTIONS, text: (days) => (days === 1 ? "每天" : `每 ${days} 天`) },
  { key: "hour", label: "清理时间（北京时间）", options: HOURS, text: (hour) => `${String(hour).padStart(2, "0")}:00` },
]

export function LogSettingsPanel() {
  const [state, setState] = useState<LogState | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    fetchLogSettings(controller.signal)
      .then(setState)
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return
        setMessage({ ok: false, text: reason instanceof Error ? reason.message : "日志设置读取失败" })
      })
    return () => controller.abort()
  }, [])

  const change = async (key: keyof LogSettings, value: number) => {
    if (!state) return
    const shorter = (key === "normalDays" || key === "issueDays") && value < state.settings[key]
    if (shorter && !window.confirm(`改为只保存 ${value} 天？更早的日志文件会立即删除，无法恢复。`)) return
    setBusy(true)
    try {
      const result = await saveLogSettings({ ...state.settings, [key]: value })
      setState(result)
      setMessage({ ok: true, text: `已保存，本次清理 ${result.removed} 个日志文件。` })
    } catch (reason) {
      setMessage({ ok: false, text: reason instanceof Error ? reason.message : "保存失败" })
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="admin-card">
      <h2>服务器日志</h2>
      {state && (
        <>
          <div className="tm-toolbar">
            {FIELDS.map((field) => (
              <label key={field.key}>
                {field.label}{" "}
                <select value={state.settings[field.key]} disabled={busy} onChange={(event) => void change(field.key, Number(event.target.value))}>
                  {[...new Set([...field.options, state.settings[field.key]])]
                    .sort((a, b) => a - b)
                    .map((value) => (
                      <option key={value} value={value}>
                        {field.text(value)}
                      </option>
                    ))}
                </select>
              </label>
            ))}
          </div>
          <p className="bk-note">
            正常记录 {state.usage.normal.files} 个文件，{size(state.usage.normal.bytes)}；异常记录 {state.usage.issue.files} 个文件，
            {size(state.usage.issue.bytes)}。异常指出错和耗时 {SLOW_REQUEST_MS / 1000} 秒以上的请求。
          </p>
        </>
      )}
      {message && <p className={`admin-msg ${message.ok ? "is-ok" : "is-error"}`}>{message.text}</p>}
      <LogIssueList />
    </section>
  )
}
