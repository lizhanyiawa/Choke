import {
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type Ref,
} from "react"

import {
  MAIL_RETENTION_DAYS,
  type MailAttachmentLine,
  type MailView,
} from "@choke/shared/mail"

import { DeskStage } from "@/desk/hud/DeskStage"
import { HudIcon, type HudIconName } from "@/desk/hud/HudIcon"
import { HudLogin } from "@/desk/hud/HudLogin"
import { HudEmpty, HudReason, HudSection } from "@/desk/hud/HudParts"
import { flyRewards } from "@/desk/panels/quests/flyRewards"

import {
  KIND_LABEL,
  daysLeft,
  deleteBlocker,
  formatMailTime,
  useMail,
  type MailEnv,
} from "./useMail"
import "./mail-tray.css"
import { useT, translate } from "@/i18n/messages"
import { getLocale } from "@/i18n/locale"

/** 附件的图标 */
const GIFT_ICON: Record<MailAttachmentLine["kind"], HudIconName> = {
  coins: "coin",
  essence: "essence",
  playerExp: "level",
  item: "gem",
  pack: "packs",
  card: "album",
}

type Filter = "all" | "unread" | "gift"

const FILTERS: readonly { id: Filter; label: string }[] = [
  { id: "all", get label() {
    return translate(getLocale(), "desk.mail.filterAll")
  } },
  { id: "unread", get label() {
    return translate(getLocale(), "desk.mail.unread")
  } },
  { id: "gift", get label() {
    return translate(getLocale(), "desk.mail.filterGift")
  } },
]

/** 筛选结果为空时说什么 */
const FILTER_EMPTY: Record<Exclude<Filter, "all">, string> = {
  get unread() {
    return translate(getLocale(), "desk.mail.emptyUnread")
  },
  get gift() {
    return translate(getLocale(), "desk.mail.emptyGift")
  },
}

const matches = (mail: MailView, filter: Filter) =>
  filter === "all" ? true : filter === "unread" ? !mail.read : mail.claimable

const num = (value: number) => value.toLocaleString("en-US")

/** 快到期（几天内）就标红 */
const SOON_DAYS = 3

/**
 * 邮件（顶栏的邮件按钮打开）：嵌在浮桌实体板里（DeskStage）。
 * 顶栏左边徽标写未读 / 待收 / 置顶，右边是三段筛选胶囊；
 * 左台是收件托盘（一叠信封），右台是摊开读的那封信。
 * 没有"一键领取"：附件要一封一封拆开收下，收下的东西飞进桌上的背包。
 */
export function MailTray({
  userId,
  ...env
}: Omit<MailEnv, "userId"> & { userId: string | null }) {
  const t = useT()
  if (!userId) {
    return (
      <DeskStage tag={t("desk.mail.stageTag")} en="MAIL" subtitle={t("desk.mail.stageSubtitle")}>
        <div className="ds-card">
          <HudLogin
            icon="mail"
            title={t("desk.mail.guestLockTitle")}
            text={t("desk.mail.guestLockText")}
          />
        </div>
      </DeskStage>
    )
  }
  return <Tray key={userId} userId={userId} {...env} />
}

function Tray({ userId, notify, onGranted }: MailEnv) {
  const t = useT()
  const mail = useMail({ userId, notify, onGranted })
  const { load, data, mails, selected, summary, busy, now, pinLimit } = mail
  const [filter, setFilter] = useState<Filter>("all")
  /**
   * 正在读的那封即使已经不符合筛选（未读里拆开了、有附件里收下了）也先留在列表里，
   * 不然一拆开它就从左边消失，左右对不上。换筛选时重新算。
   */
  const [stickyId, setStickyId] = useState<number | null>(null)
  /** 刚拆开的那封（之前是未读）：封蜡裂开 */
  const [freshId, setFreshId] = useState<number | null>(null)
  const giftsRef = useRef<HTMLUListElement>(null)

  useEffect(() => {
    void load()
  }, [load])

  const shown = mails.filter(
    (each) => matches(each, filter) || each.id === stickyId
  )
  const counts: Record<Filter, number> = {
    all: mails.length,
    unread: mails.filter((each) => !each.read).length,
    gift: mails.filter((each) => each.claimable).length,
  }
  /** 右边摊开的信一定在左边的列表里 */
  const reading =
    selected && shown.some((each) => each.id === selected.id) ? selected : null

  const open = (each: MailView) => {
    if (!each.read) setFreshId(each.id)
    setStickyId(each.id)
    mail.select(each)
  }

  /** 换筛选：手上那封不在新结果里，就换成新结果的第一封；新结果空了右边说清楚 */
  const pickFilter = (next: Filter) => {
    if (next === filter) return
    setFilter(next)
    const pure = mails.filter((each) => matches(each, next))
    if (selected && pure.some((each) => each.id === selected.id)) {
      setStickyId(selected.id)
      return
    }
    setStickyId(null)
    if (pure[0]) open(pure[0])
  }

  const claim = (each: MailView) => {
    const from = giftsRef.current?.getBoundingClientRect()
    void mail.claimOne(each, () => {
      if (from) flyRewards(from, each.lines)
    })
  }

  return (
    <DeskStage
      tag={t("desk.mail.stageTag")}
      en="MAIL"
      subtitle={
        <span className="mt-stats">
          {t("desk.mail.unread")}
          <b data-hot={summary.unread > 0 || undefined}>{summary.unread}</b>
          {t("desk.mail.statGift")}
          <b data-hot={summary.claimable > 0 || undefined}>
            {summary.claimable}
          </b>
          {t("desk.mail.statPinned")}
          <b>
            {summary.pinned}/{pinLimit}
          </b>
        </span>
      }
      actions={
        <div className="mt-filter" role="group" aria-label={t("desk.mail.filterAria")}>
          {FILTERS.map((each) => (
            <button
              key={each.id}
              type="button"
              aria-pressed={filter === each.id}
              onClick={() => pickFilter(each.id)}
            >
              {each.label}
              <small>{counts[each.id]}</small>
            </button>
          ))}
        </div>
      }
    >
      {/* 两张台面之间的缝能拖动整块板 */}
      <div className="mt" data-window-grip>
        <section className="mt-tray" aria-label={t("desk.mail.trayAria")}>
          <MailList
            mail={mail}
            shown={shown}
            filter={filter}
            onOpen={open}
            onShowAll={() => pickFilter("all")}
          />
          <p className="mt-foot">
            <HudIcon name="info" />
            <span>
              {t("desk.mail.trayRetention", { MAIL_RETENTION_DAYS, pinLimit })}
            </span>
          </p>
        </section>

        {reading ? (
          <Letter
            key={reading.id}
            mail={reading}
            now={now}
            busy={busy}
            fresh={reading.id === freshId}
            pinned={summary.pinned}
            pinLimit={pinLimit}
            giftsRef={giftsRef}
            onClaim={() => claim(reading)}
            onPin={() => void mail.togglePin(reading)}
            onDelete={() => void mail.remove(reading)}
          />
        ) : (
          <section className="mt-letter mt-letter--empty">
            {data && filter !== "all" && shown.length === 0 ? (
              <HudEmpty icon="mail-open" title={FILTER_EMPTY[filter]}>
                <p>{t("desk.mail.switchToAllHint")}</p>
                <button
                  type="button"
                  className="hud-btn hud-btn--sm"
                  onClick={() => pickFilter("all")}
                >
                  {t("desk.mail.viewAll")}
                </button>
              </HudEmpty>
            ) : (
              <HudEmpty
                icon="mail-open"
                title={mails.length > 0 ? t("desk.mail.pickLetter") : t("desk.mail.noMailYet")}
              >
                <p>{t("desk.mail.noMailDesc")}</p>
              </HudEmpty>
            )}
          </section>
        )}
      </div>
    </DeskStage>
  )
}

/** 左台那一叠信 */
function MailList({
  mail,
  shown,
  filter,
  onOpen,
  onShowAll,
}: {
  mail: ReturnType<typeof useMail>
  shown: MailView[]
  filter: Filter
  onOpen: (mail: MailView) => void
  onShowAll: () => void
}) {
  const t = useT()
  const { data, loadError, selected, now, load } = mail
  if (loadError && !data) {
    return (
      <div className="mt-list mt-list--note">
        <HudReason tone="bad">{loadError}</HudReason>
        <button
          type="button"
          className="hud-btn hud-btn--sm"
          onClick={() => void load()}
        >
          <HudIcon name="refresh" /> {t("desk.mail.fetchAgain")}
        </button>
      </div>
    )
  }
  if (!data) {
    return (
      <div className="mt-list mt-list--note" role="status">
        {t("desk.mail.fetching")}
      </div>
    )
  }
  if (shown.length === 0) {
    return filter === "all" ? (
      <div className="mt-list mt-list--note">
        <span className="mt-list__icon" aria-hidden>
          <HudIcon name="mail" />
        </span>
        <b>{t("desk.mail.trayEmpty")}</b>
        <span>{t("desk.mail.trayEmptyDesc")}</span>
      </div>
    ) : (
      <div className="mt-list mt-list--note">
        <b>{FILTER_EMPTY[filter]}</b>
        <button
          type="button"
          className="hud-btn hud-btn--sm hud-btn--ghost"
          onClick={onShowAll}
        >
          {t("desk.mail.viewAll")}
        </button>
      </div>
    )
  }
  return (
    <ul className="mt-list" aria-label={t("desk.mail.listAria")}>
      {shown.map((each, index) => {
        const left = daysLeft(each, now)
        const on = each.id === selected?.id
        const soon = !each.pinned && left !== null && left <= SOON_DAYS
        return (
          <li
            key={each.id}
            style={{ "--i": Math.min(index, 10) } as CSSProperties}
          >
            <button
              type="button"
              className={`mt-row ${on ? "is-on" : ""} ${each.read ? "" : "is-unread"}`}
              aria-current={on || undefined}
              onClick={() => onOpen(each)}
              data-sfx="none"
            >
              <span className="mt-row__env" aria-hidden>
                <HudIcon name={each.read ? "mail-open" : "mail"} />
                {!each.read && <i className="mt-row__seal" />}
              </span>
              <span className="mt-row__text">
                <b>
                  {each.title}
                  {!each.read && <span className="sr-only">{t("desk.mail.unreadSr")}</span>}
                </b>
                <small>
                  <em>{KIND_LABEL[each.kind]}</em>
                  {formatMailTime(each.createdAt)}
                </small>
                {soon && each.claimable && (
                  <small className="mt-row__auto">
                    {t("desk.mail.expiresAutoClaim", { left })}
                  </small>
                )}
              </span>
              <span className="mt-row__side">
                {each.claimable && (
                  <span className="mt-row__gift" title={t("desk.mail.unclaimedGift")}>
                    <HudIcon name="box" />
                    <span className="sr-only">{t("desk.mail.unclaimedGift")}</span>
                  </span>
                )}
                {each.pinned ? (
                  <span className="mt-row__pin" title={t("desk.mail.pinnedAria")}>
                    <HudIcon name="pin" />
                    <span className="sr-only">{t("desk.mail.pinnedAria")}</span>
                  </span>
                ) : (
                  left !== null && (
                    <small className={soon ? "is-soon" : ""}>{t("desk.mail.daysShort", { left })}</small>
                  )
                )}
              </span>
            </button>
          </li>
        )
      })}
    </ul>
  )
}

/** 右台摊开读的那一封 */
function Letter({
  mail,
  now,
  busy,
  fresh,
  pinned,
  pinLimit,
  giftsRef,
  onClaim,
  onPin,
  onDelete,
}: {
  mail: MailView
  now: number
  busy: boolean
  fresh: boolean
  pinned: number
  pinLimit: number
  giftsRef: Ref<HTMLUListElement>
  onClaim: () => void
  onPin: () => void
  onDelete: () => void
}) {
  const t = useT()
  const left = daysLeft(mail, now)
  const blocker = deleteBlocker(mail)
  const pinFull = !mail.pinned && pinned >= pinLimit
  const pinReasonId = useId()
  const deleteReasonId = useId()
  /** 最近点的是哪个键：忙的时候只在它上面写「…中」，其余键照样禁用 */
  const [doing, setDoing] = useState<"claim" | "pin" | "delete" | null>(null)
  const pending = (action: "claim" | "pin" | "delete") =>
    busy && doing === action

  return (
    <article className={`mt-letter ${fresh ? "is-fresh" : ""}`}>
      {fresh && <i className="mt-letter__seal" aria-hidden />}
      <header className="mt-letter__head">
        <span className="hud-chip hud-chip--pink">{KIND_LABEL[mail.kind]}</span>
        <h3>{mail.title}</h3>
        <p>
          {formatMailTime(mail.createdAt)}
          {mail.pinned ? (
            t("desk.mail.pinnedNoExpire")
          ) : (
            <>
              {" · "}
              <span
                className={left !== null && left <= SOON_DAYS ? "is-soon" : ""}
              >
                {t("desk.mail.detailExpiresIn", { left: left ?? 0 })}
              </span>
              {mail.claimable && t("desk.mail.detailAutoClaim")}
            </>
          )}
        </p>
      </header>

      {/* 正文和附件一起滚：信纸里只有这一个滚动区，操作栏钉在底下 */}
      <div className="mt-letter__scroll">
        <div className="mt-letter__text">
          {mail.body || <span className="hud-faint">{t("desk.mail.noBody")}</span>}
        </div>

        {mail.lines.length > 0 && (
          <div className="mt-gifts-wrap">
            <HudSection
              icon="box"
              title={t("desk.mail.attachments")}
              aside={
                mail.claimed ? (
                  <span className="mt-done">
                    <HudIcon name="check" /> {t("desk.mail.claimedBadge")}
                  </span>
                ) : (
                  t("desk.mail.itemKinds", { length: mail.lines.length })
                )
              }
            />
            <ul
              ref={giftsRef}
              className={`mt-gifts ${mail.claimed ? "is-claimed" : ""}`}
            >
              {mail.lines.map((line, index) => (
                <li
                  key={`${line.kind}-${line.label}-${index}`}
                  title={line.label}
                >
                  <span className="mt-gift__icon" data-kind={line.kind}>
                    <HudIcon name={GIFT_ICON[line.kind]} />
                  </span>
                  <span className="mt-gift__label">
                    {line.foil ? t("desk.mail.lineFoil", { label: line.label }) : line.label}
                  </span>
                  <b>×{num(line.count)}</b>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <footer className="mt-letter__actions">
        <div className="mt-letter__buttons">
          {mail.claimable && (
            <button
              type="button"
              className="hud-btn hud-btn--primary hud-btn--lg"
              onClick={() => {
                setDoing("claim")
                onClaim()
              }}
              disabled={busy}
              aria-busy={pending("claim") || undefined}
              data-sfx="none"
            >
              <HudIcon name="box" /> {pending("claim") ? t("desk.mail.claimPending") : t("desk.mail.claimBtn")}
            </button>
          )}
          <button
            type="button"
            className="hud-btn"
            onClick={() => {
              setDoing("pin")
              onPin()
            }}
            disabled={busy || pinFull}
            aria-busy={pending("pin") || undefined}
            aria-describedby={pinFull ? pinReasonId : undefined}
            data-sfx="none"
          >
            <HudIcon name="pin" />{" "}
            {pending("pin") ? t("desk.mail.working") : mail.pinned ? t("desk.mail.unpin") : t("desk.mail.pinBtn")}
          </button>
          <button
            type="button"
            className="hud-btn hud-btn--ghost mt-delete"
            onClick={() => {
              setDoing("delete")
              onDelete()
            }}
            disabled={busy || blocker !== null}
            aria-busy={pending("delete") || undefined}
            aria-describedby={blocker ? deleteReasonId : undefined}
            data-sfx="none"
          >
            <HudIcon name="trash" /> {pending("delete") ? t("desk.mail.deleting") : t("desk.mail.delete")}
          </button>
        </div>
        {/* 两条原因各说各的：置顶满了和删不掉可能同时成立 */}
        {(pinFull || blocker) && (
          <div className="mt-letter__reasons">
            {pinFull && (
              <div id={pinReasonId}>
                <HudReason>{t("desk.mail.pinFull", { pinLimit })}</HudReason>
              </div>
            )}
            {blocker && (
              <div id={deleteReasonId}>
                <HudReason>{blocker}</HudReason>
              </div>
            )}
          </div>
        )}
      </footer>
    </article>
  )
}
