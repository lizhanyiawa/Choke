import { getLocale } from "@/i18n/locale"
import { useT, translate } from "@/i18n/messages"
import { rarityName } from "@/i18n/rarity"
import { formatPublicId } from "@/lib/publicId"
import { openNotice, useNoticeState } from "@/notice/store"
import { useEffect, useState } from "react"

import { playSfx } from "@/audio/sfx"
import { useEmailCode } from "@/desk/login/useEmailCode"
import { GameCardFace } from "@/card/GameCardFace"

import {
  bindEmail,
  fetchMe,
  fetchPendingBind,
  toFace,
  type AccountKind,
  type AccountMe,
  type ApiUserCard,
  type PendingBind,
} from "@/desk/session/api"
import { emitDeskData } from "@/desk/session/events"
import { ConfirmBar } from "@/desk/shell/ConfirmBar"
import { HudIcon } from "@/desk/hud/HudIcon"
import { HudLogin } from "@/desk/hud/HudLogin"
import { DeskStage } from "@/desk/hud/DeskStage"
import { HudReason, HudSection, HudTabs } from "@/desk/hud/HudParts"
import { AccountSettings } from "@/desk/panels/player/AccountSettings"
import { BindChoice } from "@/desk/panels/player/BindChoice"
import {
  bindErrorText,
  markBindReturnConsumed,
  peekBindReturn,
} from "@/desk/panels/player/bind-return"
import { AboutPanel } from "@/desk/panels/player/AboutPanel"
import { SupportPanel } from "@/desk/panels/player/SupportPanel"
import "@/desk/panels/player/account-panel.css"

const KIND_TEXT: Record<AccountKind, string> = {
  get osu() {
    return translate(getLocale(), "desk.player.kindOsuLong")
  },
  get email() {
    return translate(getLocale(), "desk.player.kindEmailLong")
  },
  get guest() {
    return translate(getLocale(), "desk.player.kindGuestLong")
  },
}

/** 工作证上的短签 */
const KIND_SHORT: Record<AccountKind, string> = {
  osu: "osu!",
  get email() {
    return translate(getLocale(), "desk.player.kindEmail")
  },
  get guest() {
    return translate(getLocale(), "desk.player.kindGuest")
  },
}

function kindOf(me: AccountMe): AccountKind {
  if (me.kind) return me.kind
  if (me.osuId != null) return "osu"
  return me.email ? "email" : "guest"
}

type Message = { text: string; error?: boolean }

type AcctTab = "account" | "support" | "about"

const TABS = [
  { id: "account", get label() {
    return translate(getLocale(), "desk.player.tabAccount")
  }, icon: "account" },
  { id: "support", get label() {
    return translate(getLocale(), "desk.player.tabSupport")
  }, icon: "heart" },
  { id: "about", get label() {
    return translate(getLocale(), "desk.player.tabAbout")
  }, icon: "info" },
] as const

/**
 * 账号：嵌在浮桌实体板里（DeskStage）；顶栏右边是「账号 / 关于」两页签胶囊。
 * 账号页左边在下凹的展示龛里挂一张工作证（头像、名字、CHOKE ID、等级）、立一座本体卡展台，
 * 右边一块实底控制台：登录与绑定、设置，退出钉在底下；
 * 关于页整页放项目说明、参与者和协议。
 * 金币和精华在背包的钱包页，邮件在顶栏，签到、成就和 osu! 每日谱面在任务公告板。
 */
export function AccountPanel({
  initialTab = "account",
  userId,
  username,
  publicId,
  avatarUrl,
  level,
  hero,
  onLogout,
  onOpenBackpack,
  onBindResolved,
  showNotice = false,
}: {
  initialTab?: AcctTab
  userId: string | null
  username: string | null
  publicId?: number | null
  avatarUrl?: string | null
  level?: number
  hero?: ApiUserCard | null
  onLogout?: () => void
  onOpenBackpack?: () => void
  /**
   * 可选：绑定二选一确认成功后调用（扁平账号页用它刷新教程进度里的绑定状态）。
   * 传了它时，选「保留当前账号」后面板也会重读自己的账号资料（账号 ID 不变，不会自动重读）。
   * 桌面不传，行为不变。
   */
  onBindResolved?: (kept: "keep-current" | "keep-osu") => void
  /** 桌面的工牌弹窗用：多一行「赛场通告 & 更新日志」。扁平版顶栏自带公告键，不传 */
  showNotice?: boolean
}) {
  /** 记下加载失败的那个地址：换了头像地址就自然不算失败 */
  const t = useT()
  const [failedAvatar, setFailedAvatar] = useState<string | null>(null)
  const [confirmLogout, setConfirmLogout] = useState(false)
  const [tab, setTab] = useState<AcctTab>(initialTab)
  const avatarError = failedAvatar === avatarUrl
  /** 账号类型以服务端为准（绑定之后邮箱号的 id 前缀不会变），没取回来前是 null */
  const [meState, setMe] = useState<AccountMe | null>(null)
  const [pendingState, setPending] = useState<PendingBind | null>(null)
  const [meLoadFailed, setMeLoadFailed] = useState(false)
  const [pendingLoadFailed, setPendingLoadFailed] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)
  const me = userId ? meState : null
  const pending = userId ? pendingState : null
  const kind = me ? kindOf(me) : null
  const loadFailedText = [
    meLoadFailed && t("desk.player.failAccountProfile"),
    pendingLoadFailed && t("desk.player.failPendingLink"),
  ]
    .filter(Boolean)
    .join("、")
  const isGuest = kind === "guest"
  /** 从 osu! 授权回来的结果：只在面板第一次打开时显示一次 */
  const [bindReturn] = useState(peekBindReturn)
  const [bindMessage, setBindMessage] = useState<Message | null>(() =>
    bindReturn?.result === "linked"
      ? { text: t("desk.player.linkedOpenPack") }
      : bindReturn?.result === "error"
        ? { text: bindErrorText(bindReturn.reason), error: true }
        : null
  )
  const [emailForm, setEmailForm] = useState({ email: "", password: "", code: "" })
  const [emailBusy, setEmailBusy] = useState(false)
  /** 绑定邮箱的表单默认收起，点了「绑定」才展开 */
  const [emailOpen, setEmailOpen] = useState(false)
  /** 复制用户 ID 的结果，几秒后自己消失 */
  const [copied, setCopied] = useState<"ok" | "fail" | null>(null)
  const notice = useNoticeState(showNotice ? userId : null)

  useEffect(() => {
    if (!copied) return
    const timer = window.setTimeout(() => setCopied(null), 2200)
    return () => window.clearTimeout(timer)
  }, [copied])

  const copyUserId = async () => {
    if (!userId) return
    try {
      await navigator.clipboard.writeText(userId)
      setCopied("ok")
    } catch {
      setCopied("fail")
    }
  }

  useEffect(() => {
    markBindReturnConsumed()
    if (bindReturn?.result === "linked") {
      emitDeskData("user")
      emitDeskData("packs")
    }
  }, [bindReturn])

  useEffect(() => {
    if (!userId) return
    const controller = new AbortController()
    fetchMe(controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return
        setMeLoadFailed(false)
        setMe(data)
      })
      .catch(() => {
        if (!controller.signal.aborted) setMeLoadFailed(true)
      })
    fetchPendingBind(controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return
        setPendingLoadFailed(false)
        setPending(data.pending)
        if (bindReturn?.result === "choose" && !data.pending) {
          setBindMessage({
            text: translate(getLocale(), "desk.player.linkExpired"),
            error: true,
          })
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setPendingLoadFailed(true)
      })
    return () => controller.abort()
  }, [userId, bindReturn, reloadKey])

  const codeButton = useEmailCode(emailForm.email, "bind", (text) => setBindMessage({ text, error: true }))

  const handleBindEmail = async () => {
    if (emailBusy) return
    setEmailBusy(true)
    setBindMessage(null)
    try {
      const res = await bindEmail(emailForm.email.trim(), emailForm.password, emailForm.code)
      setEmailForm({ email: "", password: "", code: "" })
      setEmailOpen(false)
      setMe(await fetchMe())
      emitDeskData("user")
      playSfx("success")
      setBindMessage({
        text: t("desk.player.emailLinked", { email: res.email }),
      })
    } catch (reason) {
      playSfx("error")
      setBindMessage({
        text: reason instanceof Error ? reason.message : t("desk.player.emailLinkFailed"),
        error: true,
      })
    } finally {
      setEmailBusy(false)
    }
  }

  const tabsChip = (
    <div className="ac-tabs">
      <HudTabs
        tabs={TABS}
        value={tab}
        onChange={(next) => {
          if (next !== tab) playSfx("tab")
          setTab(next)
        }}
        label={t("desk.player.tabsAria")}
        idPrefix="acct"
      />
    </div>
  )

  if (pending) {
    return (
      <DeskStage tag={t("desk.player.tabAccount")} en="ACCOUNT" subtitle={t("desk.player.confirmLinkSubtitle")}>
        <div className="ac-bind">
          <BindChoice
            pending={pending}
            onResolved={(kept) => {
              setPending(null)
              setBindMessage({
                text:
                  kept === "keep-current"
                    ? t("desk.player.linkedArchivedOpenPack")
                    : t("desk.player.switchedArchived"),
              })
              emitDeskData("user")
              emitDeskData("packs")
              emitDeskData("items")
              if (onBindResolved) {
                if (kept === "keep-current")
                  fetchMe()
                    .then(setMe)
                    .catch(() => undefined)
                onBindResolved(kept)
              }
            }}
            onClosed={(message) => {
              setPending(null)
              setBindMessage(message ? { text: message, error: true } : null)
            }}
            onStale={(message) => {
              // 先留着旧的对比（上面已标出失效），重新拉到的是当前真实的那次；拉回来没有了就在账号页提示
              setBindMessage({ text: message, error: true })
              setReloadKey((key) => key + 1)
            }}
          />
        </div>
      </DeskStage>
    )
  }

  const idText =
    publicId != null ? `#${formatPublicId(publicId)}` : userId
  const subtitle = !username
    ? t("desk.player.notLoggedIn")
    : kind
      ? KIND_TEXT[kind]
      : meLoadFailed
        ? t("desk.player.profileLoadFailed")
        : t("desk.player.loadingProfile")

  return (
    <DeskStage tag={t("desk.player.tabAccount")} en="ACCOUNT" subtitle={subtitle} actions={tabsChip}>
      {tab === "support" ? (
        <div
          id="acct-support"
          role="tabpanel"
          aria-labelledby="acct-tab-support"
          className="ac-about"
        >
          <SupportPanel />
        </div>
      ) : tab === "about" ? (
        <div
          id="acct-about"
          role="tabpanel"
          aria-labelledby="acct-tab-about"
          className="ac-about"
        >
          <AboutPanel />
        </div>
      ) : !username ? (
        <div
          id="acct-account"
          role="tabpanel"
          aria-labelledby="acct-tab-account"
          className="ac-about ac-login"
        >
          <HudLogin
            icon="account"
            title={t("desk.player.notLoggedInYet")}
            text={t("desk.player.needLoginText")}
          >
            <a className="hud-btn" href="/login">
              {t("desk.player.emailLoginSignup")}
            </a>
          </HudLogin>
        </div>
      ) : (
        <section
          id="acct-account"
          role="tabpanel"
          aria-labelledby="acct-tab-account"
          className="ac"
          data-window-grip
        >
          {/* 左边：工作证和本体卡陈列在下凹的展示龛里；龛的空白处可以拖动整块板 */}
          <div className="ac-show" data-window-grip>
            {/* 挂绳工作证 */}
            <figure className="acct-badge" aria-label={t("desk.player.badgeAria")}>
              <span className="acct-badge__strap" aria-hidden />
              <span className="acct-badge__clip" aria-hidden />
              <div className="acct-badge__card">
                <header className="acct-badge__band">
                  <b>CHOKE!</b>
                  <span>PLAYER</span>
                </header>
                <div className="acct-badge__avatar">
                  {avatarUrl && !avatarError ? (
                    <img
                      src={avatarUrl}
                      alt=""
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      onError={() => setFailedAvatar(avatarUrl)}
                    />
                  ) : (
                    username.slice(0, 1).toUpperCase()
                  )}
                </div>
                <b className="acct-badge__name" title={username}>
                  {username}
                </b>
                <span className="acct-badge__id">
                  CHOKE ID <b className="hud-num">{idText}</b>
                </span>
                <dl className="acct-badge__facts">
                  <div>
                    <dt>{t("desk.player.level")}</dt>
                    <dd className="hud-num">
                      {level != null ? `Lv.${level}` : "—"}
                    </dd>
                  </div>
                  <div>
                    <dt>{t("desk.player.tabAccount")}</dt>
                    <dd>
                      {kind ? KIND_SHORT[kind] : meLoadFailed ? "?" : "…"}
                    </dd>
                  </div>
                </dl>
                {(me?.osuId != null || me?.hasEmail) && (
                  <footer className="acct-badge__foot">
                    {me?.osuId != null && (
                      <a
                        href={`https://osu.ppy.sh/users/${me.osuId}`}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {t("desk.player.osuProfile")}
                        <HudIcon name="external" />
                      </a>
                    )}
                    {me?.hasEmail && <span>{t("desk.player.emailLinkedTag")}</span>}
                  </footer>
                )}
              </div>
            </figure>

            {/* 本体卡：立在展台上，说明落在一张实底小卡上（压在龛里也读得清） */}
            <figure className="acct-hero">
              <figcaption className="acct-hero__label">{t("desk.player.heroLabel")}</figcaption>
              <div className="acct-hero__stand">
                {hero ? (
                  <div className="acct-hero__face">
                    <GameCardFace card={toFace(hero)} />
                  </div>
                ) : (
                  <div className="acct-hero__face acct-hero__face--empty">
                    <HudIcon name="user" />
                  </div>
                )}
              </div>
              <div className="acct-hero__info">
                {hero ? (
                  <>
                    <b className="acct-hero__name" title={hero.name}>
                      {hero.name}
                    </b>
                    <span className="acct-hero__meta">
                      {rarityName(hero.rarity, getLocale())} · Lv.{hero.level}
                    </span>
                    <p className="acct-hero__note">
                      {t("desk.player.heroLinked")}
                    </p>
                  </>
                ) : (
                  <>
                    <b className="acct-hero__name">
                      {kind && kind !== "osu" ? t("desk.player.noHeroCard") : t("desk.player.notObtained")}
                    </b>
                    <p className="acct-hero__note">
                      {kind && kind !== "osu"
                        ? t("desk.player.heroNeedLink")
                        : t("desk.player.heroInBackpack")}
                    </p>
                    {kind === "osu" && (
                      <button
                        type="button"
                        className="hud-btn hud-btn--primary hud-btn--sm"
                        onClick={onOpenBackpack}
                      >
                        {t("desk.player.goOpenMystery")}
                      </button>
                    )}
                  </>
                )}
              </div>
            </figure>
          </div>

          <aside className="acct-aside ac-side" aria-label={t("desk.player.detailsAria")}>
            <div className="ac-side__scroll">
              {loadFailedText && (
                <p className="acct-msg is-error" role="alert">
                  <HudIcon name="warn" />
                  <span>
                    {t("desk.player.loadFailedNote", { loadFailedText })}
                  </span>
                  <button
                    type="button"
                    className="hud-btn hud-btn--sm"
                    onClick={() => setReloadKey((key) => key + 1)}
                  >
                    {t("desk.player.retry")}
                  </button>
                </p>
              )}

              <section className="acct-sec">
                <HudSection icon="info" title={t("desk.player.accountInfo")} />
                <dl className="acct-info">
                  <div>
                    <dt>{t("desk.player.publicId")}</dt>
                    <dd className="hud-num">
                      {publicId != null ? `#${formatPublicId(publicId)}` : "—"}
                    </dd>
                  </div>
                  <div className="acct-info__uuid">
                    <dt>{t("desk.player.userId")}</dt>
                    <dd>
                      <code>{userId}</code>
                      <button
                        type="button"
                        className="hud-btn hud-btn--sm"
                        onClick={() => void copyUserId()}
                      >
                        {copied === "ok" ? t("desk.player.copied") : t("desk.player.copy")}
                      </button>
                    </dd>
                  </div>
                  <div>
                    <dt>{t("desk.player.accountType")}</dt>
                    <dd>
                      {kind ? KIND_TEXT[kind] : meLoadFailed ? t("desk.player.loadFailed") : t("desk.player.loadingShort")}
                    </dd>
                  </div>
                  <div>
                    <dt>osu! UID</dt>
                    <dd className="hud-num">
                      {me
                        ? me.osuId != null
                          ? me.osuId
                          : t("desk.player.notLinked")
                        : meLoadFailed
                          ? t("desk.player.loadFailed")
                          : t("desk.player.loadingShort")}
                    </dd>
                  </div>
                </dl>
                <p
                  className={`acct-info__flash${copied === "fail" ? " is-error" : ""}`}
                  role="status"
                >
                  {copied === "ok"
                    ? t("desk.player.idCopied")
                    : copied === "fail"
                      ? t("desk.player.idCopyFailed")
                      : ""}
                </p>
              </section>

              {showNotice && (
                <button
                  type="button"
                  className="acct-notice"
                  onClick={() => openNotice("full", userId)}
                >
                  <span>{t("notice.deskEntry")}</span>
                  {notice.unread && (
                    <i className="acct-notice__dot" role="img" aria-label={t("desk.player.unreadAria")} />
                  )}
                  <span className="acct-notice__chev" aria-hidden>
                    ›
                  </span>
                </button>
              )}

              <section className="acct-sec">
                <HudSection icon="link" title={t("desk.player.loginAndLink")} />
                {isGuest && (
                  <HudReason tone="bad">
                    {t("desk.player.guestProgressNote")}
                  </HudReason>
                )}
                <ul className="acct-binds">
                  <li className="acct-bind">
                    <span
                      className="acct-bind__icon acct-bind__icon--osu"
                      aria-hidden
                    >
                      osu!
                    </span>
                    <span className="acct-bind__text">
                      <b>{t("desk.player.osuAccount")}</b>
                      <small>
                        {kind === "osu"
                          ? t("desk.player.osuConnectedNote")
                          : t("desk.player.osuLinkNote")}
                      </small>
                    </span>
                    {kind === "osu" ? (
                      <span className="acct-bind__ok">
                        <HudIcon name="check" /> {t("desk.player.connected")}
                      </span>
                    ) : (
                      kind && (
                        <a
                          className="hud-btn hud-btn--primary hud-btn--sm"
                          href="/auth/osu/bind"
                        >
                          {t("desk.player.linkBtn")}
                        </a>
                      )
                    )}
                  </li>
                  <li className="acct-bind">
                    <span className="acct-bind__icon" aria-hidden>
                      <HudIcon name="mail" />
                    </span>
                    <span className="acct-bind__text">
                      <b>{t("desk.player.emailLogin")}</b>
                      <small>
                        {me?.hasEmail
                          ? t("desk.player.emailLinkedNote")
                          : t("desk.player.emailLinkNote")}
                      </small>
                    </span>
                    {me?.hasEmail ? (
                      <span className="acct-bind__ok">
                        <HudIcon name="check" /> {t("desk.player.linked")}
                      </span>
                    ) : (
                      me && (
                        <button
                          type="button"
                          className="hud-btn hud-btn--sm"
                          aria-expanded={emailOpen}
                          onClick={() => setEmailOpen((open) => !open)}
                        >
                          {emailOpen ? t("desk.player.collapse") : t("desk.player.linkBtn")}
                        </button>
                      )
                    )}
                  </li>
                </ul>
                {me && !me.hasEmail && emailOpen && (
                  <form
                    className="acct-email"
                    onSubmit={(event) => {
                      event.preventDefault()
                      void handleBindEmail()
                    }}
                  >
                    <input
                      className="hud-input"
                      type="email"
                      autoComplete="email"
                      autoFocus
                      placeholder={t("desk.player.email")}
                      aria-label={t("desk.player.email")}
                      value={emailForm.email}
                      onChange={(event) =>
                        setEmailForm((f) => ({
                          ...f,
                          email: event.target.value,
                        }))
                      }
                    />
                    <input
                      className="hud-input"
                      type="password"
                      autoComplete="new-password"
                      placeholder={t("desk.player.passwordHint")}
                      aria-label={t("desk.player.password")}
                      value={emailForm.password}
                      onChange={(event) =>
                        setEmailForm((f) => ({
                          ...f,
                          password: event.target.value,
                        }))
                      }
                    />
                    <input
                      className="hud-input"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      maxLength={6}
                      placeholder={t("email.code")}
                      aria-label={t("email.code")}
                      value={emailForm.code}
                      onChange={(event) =>
                        setEmailForm((f) => ({
                          ...f,
                          code: event.target.value,
                        }))
                      }
                    />
                    <button
                      type="button"
                      className="hud-btn hud-btn--sm"
                      disabled={codeButton.disabled}
                      onClick={() => void codeButton.send()}
                    >
                      {codeButton.label}
                    </button>
                    <button
                      type="submit"
                      className="hud-btn hud-btn--sm hud-btn--primary"
                      disabled={
                        emailBusy ||
                        !emailForm.email.trim() ||
                        emailForm.password.length < 8 ||
                        !emailForm.code.trim()
                      }
                    >
                      {emailBusy ? t("desk.player.linking") : t("desk.player.linkEmail")}
                    </button>
                  </form>
                )}
                {bindMessage && (
                  <p
                    className={`acct-msg ${bindMessage.error ? "is-error" : "is-ok"}`}
                    role={bindMessage.error ? "alert" : "status"}
                  >
                    <HudIcon name={bindMessage.error ? "warn" : "check"} />
                    <span>{bindMessage.text}</span>
                  </p>
                )}
              </section>

              <AccountSettings />
            </div>

            <div className="acct-logout">
              {confirmLogout ? (
                <ConfirmBar
                  danger
                  confirmLabel={t("desk.player.confirmLogout")}
                  message={
                    isGuest
                      ? t("desk.player.logoutGuestAsk")
                      : t("desk.player.logoutAsk")
                  }
                  onCancel={() => setConfirmLogout(false)}
                  onConfirm={() => {
                    playSfx("click")
                    setConfirmLogout(false)
                    onLogout?.()
                  }}
                />
              ) : (
                <button
                  type="button"
                  className="hud-btn hud-btn--sm hud-btn--ghost acct-logout__btn"
                  onClick={() => setConfirmLogout(true)}
                >
                  <HudIcon name="logout" />
                  {t("desk.player.logout")}
                </button>
              )}
            </div>
          </aside>
        </section>
      )}
    </DeskStage>
  )
}
