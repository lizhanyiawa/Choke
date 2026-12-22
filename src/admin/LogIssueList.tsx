import { useEffect, useState } from "react"

import type { LogIssue } from "@choke/shared/log-settings"

import { fetchLogIssues } from "./api"

const timeFmt = new Intl.DateTimeFormat("zh-CN", {
  timeZone: "Asia/Shanghai",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
})

function summary(issue: LogIssue) {
  if (!issue.url) return issue.message
  const result = issue.status ?? "中断"
  const ms = issue.ms === undefined ? "" : ` · ${issue.ms}ms`
  return `${result} · ${issue.method} ${issue.url}${ms}`
}

export function LogIssueList() {
  const [issues, setIssues] = useState<LogIssue[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    fetchLogIssues(controller.signal)
      .then((data) => {
        setIssues(data.issues)
        setError(null)
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return
        setError(reason instanceof Error ? reason.message : "异常记录读取失败")
      })
    return () => controller.abort()
  }, [reloadKey])

  return (
    <>
      <div className="tm-toolbar">
        <strong>最近的异常记录</strong>
        <button type="button" className="bk-btn bk-btn--sm" onClick={() => setReloadKey((key) => key + 1)}>
          刷新
        </button>
        <span className="bk-note">最多 100 条，新的在前</span>
      </div>
      {error && <p className="admin-msg is-error">{error}</p>}
      {issues?.length === 0 && <p className="bk-note">还没有异常记录。</p>}
      {issues && issues.length > 0 && (
        <ul className="tm-issues">
          {issues.map((issue, index) => (
            <li key={`${issue.time}-${index}`}>
              <span className="bk-note">{timeFmt.format(issue.time)}</span>{" "}
              <span className="tm-mono">{summary(issue)}</span>
              {issue.userId && <span className="bk-note"> · 用户 {issue.userId}</span>}
              {issue.error && (
                <details>
                  <summary>错误详情</summary>
                  <pre className="tm-mono">{issue.error}</pre>
                </details>
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  )
}
