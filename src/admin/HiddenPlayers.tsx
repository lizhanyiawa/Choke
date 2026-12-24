import { useCallback, useEffect, useState } from "react"

import { fetchHiddenPlayers, hidePlayer, unhidePlayer, type HiddenPlayerRow } from "./api"

const errorText = (reason: unknown) => (reason instanceof Error ? reason.message : "操作失败")

/** 接受纯数字或 osu! 主页链接 */
const parseOsuId = (text: string) => {
  const match = text.trim().match(/^(?:https?:\/\/osu\.ppy\.sh\/(?:users|u)\/)?(\d+)(?:\/\w*)?\/?$/)
  return match ? Number(match[1]) : null
}

export function HiddenPlayers() {
  const [rows, setRows] = useState<HiddenPlayerRow[] | null>(null)
  const [input, setInput] = useState("")
  const [reason, setReason] = useState("")
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const reload = useCallback(() => {
    fetchHiddenPlayers()
      .then((res) => setRows(res.players))
      .catch((why: unknown) => setError(errorText(why)))
  }, [])

  useEffect(() => {
    reload()
  }, [reload])

  const run = async (task: () => Promise<string>) => {
    setBusy(true)
    setError(null)
    setMessage(null)
    try {
      setMessage(await task())
      reload()
    } catch (why) {
      setError(errorText(why))
    } finally {
      setBusy(false)
    }
  }

  const add = () => {
    const osuId = parseOsuId(input)
    if (osuId === null) {
      setError("请填 osu! 用户 ID（数字）或主页链接")
      return
    }
    if (!window.confirm(`隐藏 osu! 玩家 ${osuId}？他的卡会停止掉落，名字和头像换成占位。`)) return
    void run(async () => {
      const result = await hidePlayer(osuId, reason.trim())
      setInput("")
      setReason("")
      return result.cards ? `已隐藏，处理了 ${result.cards} 张卡` : "已加入名单，目前卡库里没有这个玩家的卡"
    })
  }

  const remove = (row: HiddenPlayerRow) => {
    if (!window.confirm(`恢复显示 osu! 玩家 ${row.osuId}？`)) return
    void run(async () => {
      await unhidePlayer(row.osuId)
      return "已恢复"
    })
  }

  return (
    <div className="admin-grid">
      <section className="admin-card">
        <h2>隐藏玩家卡</h2>
        <p className="bk-note">
          公共卡和镜像卡停止掉落，并从公共卡池和图鉴撤下；已经发出去的卡保留数值，名字、头像、主页链接换成占位。对方自己的本体卡不受影响。可以撤销。
        </p>
        <div className="admin-row">
          <input type="text" placeholder="osu! 用户 ID 或主页链接" value={input} onChange={(e) => setInput(e.target.value)} />
          <input type="text" placeholder="备注（选填）" maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} />
          <button type="button" className="bk-btn bk-btn--main bk-btn--sm" disabled={busy || !input.trim()} onClick={add}>
            隐藏
          </button>
        </div>
        {message && <p className="bk-note">{message}</p>}
        {error && <p className="bk-error" role="alert">{error}</p>}
      </section>

      <section className="admin-card">
        <h2>当前名单</h2>
        {rows === null && <p className="bk-note">加载中…</p>}
        {rows?.length === 0 && <p className="bk-note">名单是空的。</p>}
        <ul className="admin-history">
          {rows?.map((row) => (
            <li key={row.osuId}>
              <div className="admin-history__top">
                <strong>
                  {row.name ?? "（卡库里没有卡）"}（{row.osuId}）
                </strong>
                <span className="bk-note">
                  {row.cards} 张卡 · {new Date(row.hiddenAt).toLocaleString("zh-CN")}
                </span>
              </div>
              {row.reason && <p className="bk-note">{row.reason}</p>}
              <button type="button" className="bk-btn bk-btn--ghost bk-btn--sm" disabled={busy} onClick={() => remove(row)}>
                恢复显示
              </button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}
