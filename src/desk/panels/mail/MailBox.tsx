import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react"
import { createPortal } from "react-dom"
import {
  GiCardRandom,
  GiCheckMark,
  GiCrystalShine,
  GiCutDiamond,
  GiEnvelope,
  GiOpenTreasureChest,
  GiPin,
  GiTwoCoins,
  GiUpgrade,
} from "react-icons/gi"
// 顶栏按钮用线条图标，和扁平界面的导航、设置键同一套
import { LuMail } from "react-icons/lu"

import { MAIL_RETENTION_DAYS, type MailAttachmentLine, type MailKind, type MailView } from "@choke/shared/mail"

import { playSfx } from "@/audio/sfx"
import { useModal } from "@/ui/useModal"
import { usePresence } from "@/ui/usePresence"

import {
  claimAllMails,
  claimMail,
  deleteMail,
  fetchMails,
  fetchMailSummary,
  pinMail,
  readMail,
  type MailBoxData,
  type MailSummary,
} from "@/desk/session/api"

import "@/ui/book.css"
import "@/desk/panels/mail/mail-box.css"
import { useT, translate } from "@/i18n/messages"
import { getLocale } from "@/i18n/locale"

const SUMMARY_POLL_MS = 60_000
const DAY_MS = 24 * 60 * 60 * 1000
const NO_MAILS: MailView[] = []
/** 和 mail-box.css 里弹层离场动画的时长一致 */
const EXIT_MS = 170

const ATTACHMENT_ICON = {
  coins: GiTwoCoins,
  essence: GiCutDiamond,
  playerExp: GiUpgrade,
  item: GiCrystalShine,
  pack: GiOpenTreasureChest,
  card: GiCardRandom,
} as const

const KIND_LABEL: Readonly<Record<MailKind, string>> = {
  get system() {
    return translate(getLocale(), "desk.mail.kindSystem")
  },
  get expedition() {
    return translate(getLocale(), "desk.mail.kindExpedition")
  },
  get reward() {
    return translate(getLocale(), "desk.mail.kindReward")
  },
}

type Notify = (text: string, kind?: "info" | "success" | "error") => void

interface MailBoxProps {
  userId: string
  /** 领到金币、卡包、卡牌后让桌面刷新钱包和库存 */
  onGranted: () => void
  notify: Notify
}

function formatTime(iso: string): string {
  const date = new Date(iso)
  const pad = (n: number) => String(n).padStart(2, "0")
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function daysLeft(mail: MailView, now: number): number | null {
  if (!mail.expiresAt) return null
  return Math.max(0, Math.ceil((new Date(mail.expiresAt).getTime() - now) / DAY_MS))
}

const badgeOf = (summary: MailSummary) => Math.max(summary.unread, summary.claimable)

function AttachmentChip({ line }: { line: MailAttachmentLine }) {
  const t = useT()
  const Icon = ATTACHMENT_ICON[line.kind]
  return (
    <span className={`mail-chip ${line.foil ? "is-foil" : ""}`} title={line.label}>
      <Icon className="mail-chip__icon" aria-hidden />
      <span className="mail-chip__label">{line.foil ? t("desk.mail.lineFoil", { label: line.label }) : line.label}</span>
      <span className="mail-chip__count">×{line.count.toLocaleString("en-US")}</span>
    </span>
  )
}

export function MailBox({ userId, onGranted, notify }: MailBoxProps) {
  const t = useT()
  const [open, setOpen] = useState(false)
  const [data, setData] = useState<MailBoxData | null>(null)
  const [summary, setSummary] = useState<MailSummary>({ unread: 0, claimable: 0, pinned: 0 })
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const seq = useRef(0)
  const panelRef = useRef<HTMLElement>(null)
  const { mounted, leaving } = usePresence(open, EXIT_MS)

  const fail = useCallback(
    (reason: unknown) => {
      playSfx("error")
      notify(reason instanceof Error ? reason.message : translate(getLocale(), "desk.mail.actionFailed"), "error")
    },
    [notify],
  )

  const load = useCallback(async () => {
    const mine = ++seq.current
    try {
      const next = await fetchMails(userId)
      if (mine !== seq.current) return
      setData(next)
      setSummary(next.summary)
      setNow(Date.now())
      setLoadError(null)
      setSelectedId((current) => (current !== null && next.mails.some((m) => m.id === current) ? current : null))
    } catch (reason) {
      if (mine !== seq.current) return
      setLoadError(reason instanceof Error ? reason.message : translate(getLocale(), "desk.mail.loadFailed"))
    }
  }, [userId])

  // 红点：打开前只拉统计，开着面板时用列表自带的统计
  useEffect(() => {
    if (open) return
    let cancelled = false
    /** 第一次拉到的数只是现状；之后变多了才算「来新邮件」，响一声铃 */
    let known: number | null = null
    const poll = () => {
      fetchMailSummary(userId)
        .then((next) => {
          if (cancelled) return
          const count = badgeOf(next)
          if (known !== null && count > known) playSfx("notify")
          known = count
          setSummary(next)
        })
        .catch(() => {})
    }
    poll()
    const timer = window.setInterval(poll, SUMMARY_POLL_MS)
    const onVisible = () => document.visibilityState === "visible" && poll()
    document.addEventListener("visibilitychange", onVisible)
    return () => {
      cancelled = true
      window.clearInterval(timer)
      document.removeEventListener("visibilitychange", onVisible)
    }
  }, [userId, open])

  const close = useCallback(() => {
    playSfx("close")
    setOpen(false)
  }, [])

  // Esc 关闭、Tab 留在弹层里、关掉后焦点还给邮箱按钮；Esc 被这里拦下，底下翻开的书不会跟着合上
  useModal(panelRef, { active: open, onClose: close })

  const openPanel = () => {
    playSfx("open")
    setOpen(true)
    void load()
  }

  const mails = data?.mails ?? NO_MAILS
  const selected = mails.find((m) => m.id === selectedId) ?? null

  const select = (mail: MailView) => {
    if (mail.id !== selectedId) playSfx("paper")
    setSelectedId(mail.id)
    if (mail.read) return
    setData((prev) =>
      prev ? { ...prev, mails: prev.mails.map((m) => (m.id === mail.id ? { ...m, read: true } : m)) } : prev,
    )
    setSummary((prev) => ({ ...prev, unread: Math.max(0, prev.unread - 1) }))
    readMail(userId, mail.id).catch((reason: unknown) => {
      // 标记已读失败时回滚本地已读状态并提示
      setData((prev) =>
        prev ? { ...prev, mails: prev.mails.map((m) => (m.id === mail.id ? { ...m, read: false } : m)) } : prev,
      )
      setSummary((prev) => ({ ...prev, unread: prev.unread + 1 }))
      fail(reason)
    })
  }

  const run = async (task: () => Promise<void>) => {
    if (busy) return
    setBusy(true)
    try {
      await task()
    } catch (reason) {
      fail(reason)
      await load()
    } finally {
      setBusy(false)
    }
  }

  const claimOne = (mail: MailView) =>
    run(async () => {
      await claimMail(userId, mail.id)
      playSfx("claim")
      notify(t("desk.mail.claimedToast"), "success")
      onGranted()
      await load()
    })

  const claimAll = () =>
    run(async () => {
      const { claimed, failed } = await claimAllMails(userId)
      playSfx(claimed > 0 ? "claim" : "deny")
      const failNote = failed && failed.length > 0 ? t("desk.mail.skippedNote", { length: failed.length }) : ""
      notify(
        claimed > 0 ? t("desk.mail.claimAllDone", { claimed, failNote }) : t("desk.mail.claimAllNone", { failNote }),
        claimed > 0 ? "success" : "info",
      )
      if (claimed > 0) onGranted()
      await load()
    })

  const togglePin = (mail: MailView) =>
    run(async () => {
      await pinMail(userId, mail.id, !mail.pinned)
      playSfx(mail.pinned ? "unequip" : "stamp")
      await load()
    })

  const remove = (mail: MailView) =>
    run(async () => {
      await deleteMail(userId, mail.id)
      playSfx("tear")
      setSelectedId(null)
      await load()
    })

  const badge = badgeOf(summary)
  const pinLimit = data?.pinLimit ?? 20
  const selectedLeft = selected ? daysLeft(selected, now) : null

  return (
    <>
      {/* 开关的声音在 openPanel / close 里，按钮自己不出默认按键音 */}
      <button
        type="button"
        className="desk-button desk-mail-button"
        onClick={openPanel}
        aria-label={badge > 0 ? t("desk.mail.mailboxAria", { unread: summary.unread, claimable: summary.claimable }) : t("desk.mail.mailbox")}
        title={t("desk.mail.mailbox")}
      >
        <LuMail className="desk-mail-button__icon" aria-hidden /> {t("desk.mail.mailbox")}
        {badge > 0 && (
          // key 用数字：数量一变就重新挂载，红点鼓一下
          <span key={badge} className="desk-mail-button__badge">
            {badge > 99 ? "99+" : badge}
          </span>
        )}
      </button>

      {mounted &&
        createPortal(
          <div
            className={`mail-backdrop ${leaving ? "is-leaving" : ""}`}
            onPointerDown={(event) => event.target === event.currentTarget && close()}
          >
            <section ref={panelRef} className="mail-panel" role="dialog" aria-modal="true" aria-label={t("desk.mail.mailbox")}>
              <header className="mail-panel__head">
                <div>
                  <span className="bk-label">MAILBOX</span>
                  <h2 className="mail-panel__title">{t("desk.mail.mailbox")}</h2>
                </div>
                <p className="mail-panel__counts bk-note" aria-live="polite">
                  <span>
                    {t("desk.mail.unread")} <b>{summary.unread}</b>
                  </span>
                  <span>
                    {t("desk.mail.toClaim")} <b>{summary.claimable}</b>
                  </span>
                  <span>
                    {t("desk.mail.pinnedLabel")} <b>{summary.pinned}</b>/{pinLimit}
                  </span>
                </p>
                <div className="mail-panel__actions">
                  <button
                    type="button"
                    className="bk-btn bk-btn--main bk-btn--sm"
                    onClick={claimAll}
                    disabled={busy || summary.claimable === 0}
                    data-sfx="none"
                  >
                    {summary.claimable > 0 ? t("desk.mail.claimAllN", { n: summary.claimable }) : t("desk.mail.claimAll")}
                  </button>
                  <button type="button" className="bk-btn bk-btn--ghost bk-btn--sm" onClick={close} aria-label={t("desk.mail.closeMailbox")}>
                    {t("desk.mail.close")}
                  </button>
                </div>
              </header>

              <div className="mail-panel__body">
                <ul className="mail-list" aria-label={t("desk.mail.listAria")}>
                  {!data && !loadError && (
                    <li className="mail-empty bk-note" role="status">
                      <i className="mail-empty__spin" aria-hidden />
                      {t("desk.mail.loading")}
                    </li>
                  )}
                  {loadError && (
                    <li className="mail-empty bk-note">
                      {loadError}
                      <button type="button" className="bk-btn bk-btn--ghost bk-btn--sm" onClick={() => void load()}>
                        {t("desk.mail.retry")}
                      </button>
                    </li>
                  )}
                  {data && mails.length === 0 && (
                    <li className="mail-empty bk-note">
                      <GiEnvelope className="mail-empty__icon" aria-hidden />
                      {t("desk.mail.emptyMailbox")}
                    </li>
                  )}
                  {mails.map((mail, index) => {
                    const left = daysLeft(mail, now)
                    return (
                      <li key={mail.id} style={{ "--i": Math.min(index, 10) } as CSSProperties}>
                        <button
                          type="button"
                          className={`mail-row ${mail.id === selectedId ? "is-on" : ""} ${mail.read ? "" : "is-unread"}`}
                          aria-current={mail.id === selectedId || undefined}
                          onClick={() => select(mail)}
                          data-sfx="none"
                        >
                          <span className="mail-row__top">
                            {!mail.read && <i className="mail-row__dot" aria-label={t("desk.mail.unread")} />}
                            {mail.pinned && <GiPin className="mail-row__pin" aria-label={t("desk.mail.pinnedAria")} />}
                            <span className="mail-row__title">{mail.title}</span>
                            {mail.claimable && (
                              <GiOpenTreasureChest className="mail-row__gift" aria-label={t("desk.mail.giftAria")} />
                            )}
                          </span>
                          <span className="mail-row__meta">
                            <span>
                              <em>{KIND_LABEL[mail.kind]}</em>
                              {formatTime(mail.createdAt)}
                            </span>
                            {left !== null && <span className={left <= 3 ? "is-soon" : ""}>{t("desk.mail.daysLeft", { left })}</span>}
                          </span>
                        </button>
                      </li>
                    )
                  })}
                </ul>

                {!selected ? (
                  <article className="mail-detail mail-detail--empty">
                    <GiEnvelope className="mail-empty__icon" aria-hidden />
                    <p className="bk-note">{mails.length > 0 ? t("desk.mail.pickMail") : t("desk.mail.noMailHint")}</p>
                  </article>
                ) : (
                  // key 用邮件 id：换一封信，正文重新浮上来
                  <article key={selected.id} className="mail-detail">
                    <header className="mail-detail__head">
                      <span className="bk-tag">{KIND_LABEL[selected.kind]}</span>
                      <h3 className="mail-detail__title">{selected.title}</h3>
                    </header>
                    <p className="bk-note">
                      {formatTime(selected.createdAt)}
                      {selected.pinned
                        ? t("desk.mail.pinnedNoExpire")
                        : t("desk.mail.expiresIn", { left: selectedLeft ?? 0 }) + (selected.claimable ? t("desk.mail.expiresAuto") : "")}
                    </p>
                    {selected.body && <div className="mail-detail__text">{selected.body}</div>}
                    {selected.lines.length > 0 && (
                      <div className="mail-detail__attachments">
                        <span className="bk-label">{t("desk.mail.attachments")}</span>
                        <div className={`mail-chips ${selected.claimed ? "is-claimed" : ""}`}>
                          {selected.lines.map((line, index) => (
                            <AttachmentChip key={`${line.kind}-${line.label}-${index}`} line={line} />
                          ))}
                        </div>
                        {selected.claimed && (
                          <span className="mail-claimed">
                            <GiCheckMark aria-hidden /> {t("desk.mail.claimed")}
                          </span>
                        )}
                      </div>
                    )}
                    <div className="mail-detail__buttons">
                      {selected.claimable && (
                        <button
                          type="button"
                          className="bk-btn bk-btn--main"
                          onClick={() => claimOne(selected)}
                          disabled={busy}
                          data-sfx="none"
                        >
                          {t("desk.mail.claimAttachments")}
                        </button>
                      )}
                      <button
                        type="button"
                        className="bk-btn"
                        onClick={() => togglePin(selected)}
                        disabled={busy}
                        title={t("desk.mail.pinLimitTitle", { pinLimit, pinned: summary.pinned })}
                        data-sfx="none"
                      >
                        {selected.pinned ? t("desk.mail.unpin") : t("desk.mail.pinBtn")}
                      </button>
                      <button
                        type="button"
                        className="bk-btn bk-btn--ghost bk-btn--danger"
                        onClick={() => remove(selected)}
                        disabled={busy || selected.claimable || selected.pinned}
                        title={
                          selected.claimable
                            ? t("desk.mail.deleteNeedClaim")
                            : selected.pinned
                              ? t("desk.mail.deleteNeedUnpin")
                              : t("desk.mail.deleteMail")
                        }
                        data-sfx="none"
                      >
                        {t("desk.mail.delete")}
                      </button>
                    </div>
                  </article>
                )}
              </div>
              <footer className="mail-panel__foot bk-note">
                {t("desk.mail.retentionNote", { MAIL_RETENTION_DAYS, pinLimit })}
              </footer>
            </section>
          </div>,
          document.body,
        )}
    </>
  )
}
