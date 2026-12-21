import { useEffect, useRef, useState, type KeyboardEvent } from "react"
import { createPortal } from "react-dom"
import { LuX } from "react-icons/lu"

import { HoverTip } from "@/components/HoverTip"
import { useT, type MessageKey } from "@/i18n/messages"
import { useModal } from "@/ui/useModal"
import { usePresence } from "@/ui/usePresence"

import {
  CHANGELOG,
  latestEntry,
  sortedNotices,
  splitHighlights,
  type ChangeType,
  type ChangelogEntry,
} from "./changelogData"
import { closeNotice, openNotice, useNoticeState } from "./store"

import "./notice.css"

/** 和 notice.css 里离场动画的时长一致 */
const EXIT_MS = 180

const GROUPS: readonly { type: ChangeType; label: MessageKey }[] = [
  { type: "new", label: "notice.group.new" },
  { type: "adjust", label: "notice.group.adjust" },
  { type: "fix", label: "notice.group.fix" },
]

/** 正文里命中关键词的部分上色，其余原样输出 */
function Rich({ text }: { text: string }) {
  return (
    <>
      {splitHighlights(text).map((piece, index) =>
        piece.tone ? (
          <mark key={index} className={`nt-hl nt-hl--${piece.tone}`}>
            {piece.text}
          </mark>
        ) : (
          piece.text
        )
      )}
    </>
  )
}

/** 水印字号随版本号长短走，长版本号也别被裁得太狠 */
function watermarkSize(version: string) {
  if (version.length <= 5) return 112
  if (version.length <= 7) return 88
  return 68
}

/** 右栏：当前版本的更新日志，按 新增 / 调整 / 修复 分组，空组不显示 */
function ChangeGroups({ entry }: { entry: ChangelogEntry }) {
  const t = useT()
  const groups = GROUPS.map((group) => ({
    ...group,
    items: entry.changes.filter((change) => change.type === group.type),
  })).filter((group) => group.items.length > 0)

  if (groups.length === 0) return <p className="nt-empty">{t("notice.empty")}</p>

  return (
    <>
      {groups.map((group) => (
        <section key={group.type} className={`nt-group nt-group--${group.type}`}>
          <h3 className="nt-group__title">
            <span>{t(group.label)}</span>
            <i>{String(group.items.length).padStart(2, "0")}</i>
          </h3>
          <ul className="nt-group__list">
            {group.items.map((change) => (
              <li key={change.text}>
                <Rich text={change.text} />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  )
}

/**
 * 横版双栏「赛场特刊」：左栏是本期封面和置顶通告，右栏是版本切换加分组日志。
 * 只在弹窗挂载时存在，所以每次打开都从最新一版看起。
 */
function NoticePanel({ ownerId, leaving }: { ownerId: string | null; leaving: boolean }) {
  const t = useT()
  const panelRef = useRef<HTMLElement>(null)
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([])
  const [version, setVersion] = useState(() => latestEntry()?.version ?? "")
  const close = () => closeNotice(ownerId)
  useModal(panelRef, { active: true, onClose: close })

  const entry = CHANGELOG.find((item) => item.version === version) ?? CHANGELOG[0] ?? null
  const notices = sortedNotices()

  const onTabKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const count = CHANGELOG.length
    const current = CHANGELOG.findIndex((item) => item.version === entry?.version)
    let next = -1
    if (event.key === "ArrowRight") next = (current + 1) % count
    else if (event.key === "ArrowLeft") next = (current - 1 + count) % count
    else if (event.key === "Home") next = 0
    else if (event.key === "End") next = count - 1
    if (next < 0 || count === 0) return
    event.preventDefault()
    setVersion(CHANGELOG[next].version)
    tabRefs.current[next]?.focus()
  }

  return (
    <div
      className={`nt-backdrop ${leaving ? "is-leaving" : ""}`}
      role="presentation"
      onPointerDown={(event) => event.target === event.currentTarget && close()}
    >
      <section ref={panelRef} className="nt-modal" role="dialog" aria-modal="true" aria-label={t("notice.title")}>
        <header className="nt-bar">
          <div className="nt-tabs" role="tablist" aria-label={t("notice.versions")} onKeyDown={onTabKey}>
            {CHANGELOG.map((item, index) => {
              const selected = item.version === entry?.version
              return (
                <button
                  key={item.version}
                  ref={(node) => {
                    tabRefs.current[index] = node
                  }}
                  type="button"
                  role="tab"
                  id={`nt-tab-${item.version}`}
                  aria-selected={selected}
                  aria-controls="nt-panel"
                  tabIndex={selected ? 0 : -1}
                  className={selected ? "nt-tab is-active" : "nt-tab"}
                  onClick={() => setVersion(item.version)}
                >
                  v{item.version}
                </button>
              )
            })}
          </div>
          <HoverTip tip={t("notice.close")} side="bottom" align="end">
            <button type="button" className="nt-close" aria-label={t("notice.close")} onClick={close}>
              <LuX aria-hidden />
            </button>
          </HoverTip>
        </header>

        <aside className="nt-cover">
          <div className="nt-cover__bg" aria-hidden>
            <i className="nt-cover__band" />
            {entry && (
              <span
                key={entry.version}
                className="nt-watermark"
                style={{ fontSize: watermarkSize(entry.version) }}
              >
                {entry.version}
              </span>
            )}
          </div>
          <div className="nt-cover__in">
            <div className="nt-masthead">
              <span className="nt-badge">PATCH // v{entry?.version ?? "-"}</span>
              <span className="nt-slashes" aria-hidden>
                <i />
                <i />
              </span>
              <span className="nt-issue">{t("notice.issue")}</span>
            </div>

            {notices.map((notice) => (
              <article key={notice.noticeId} className={notice.urgent ? "nt-notice is-urgent" : "nt-notice"}>
                <p className="nt-notice__label">
                  {notice.urgent && <b className="nt-urgent">{t("notice.urgent")}</b>}
                  {t("notice.pinned")}
                </p>
                <h2 className="nt-notice__title">{notice.title}</h2>
                {notice.lines.map((line) => (
                  <p key={line} className="nt-notice__line">
                    <Rich text={line} />
                  </p>
                ))}
              </article>
            ))}
          </div>
        </aside>

        <div
          key={entry?.version ?? "empty"}
          className="nt-scroll"
          role="tabpanel"
          id="nt-panel"
          aria-labelledby={entry ? `nt-tab-${entry.version}` : undefined}
        >
          {entry ? <ChangeGroups entry={entry} /> : <p className="nt-empty">{t("notice.empty")}</p>}
        </div>

        <footer className="nt-foot">
          <p className="nt-foot__date">
            <span>{t("notice.released")}</span>
            {entry && <time dateTime={entry.date}>{entry.date}</time>}
          </p>
          <button type="button" className="nt-btn" onClick={close}>
            <span>{t("notice.gotIt")}</span>
          </button>
        </footer>
      </section>
    </div>
  )
}

/**
 * 公告与更新日志弹窗的宿主：扁平顶栏的「公告」、实体桌面的 CHOKE STAFF 工牌都开它，读同一份 changelogData。
 * 进首页时跨版本自动弹一次（调用方用 autoPopup 控制，新手引导期间不弹）；关掉才记已读。
 */
export function NoticeHost({ ownerId, autoPopup = false }: { ownerId: string | null; autoPopup?: boolean }) {
  const { mode, autoPopup: due } = useNoticeState(ownerId)

  useEffect(() => {
    if (autoPopup && due && mode === null) openNotice("digest", ownerId)
  }, [autoPopup, due, mode, ownerId])

  const { mounted, leaving } = usePresence(mode !== null, EXIT_MS)
  if (!mounted) return null

  return createPortal(<NoticePanel ownerId={ownerId} leaving={leaving} />, document.body)
}
