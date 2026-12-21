import { useState } from "react"

import { playSfx } from "@/audio/sfx"
import { getLocale } from "@/i18n/locale"
import { rarityName } from "@/i18n/rarity"
import type { Rarity } from "@choke/shared/types"
import {
  ApiError,
  cancelBind,
  resolveBind,
  type AccountKind,
  type BindAccountSummary,
  type PendingBind,
} from "@/desk/session/api"
import { ConfirmBar } from "@/desk/shell/ConfirmBar"
import { HudIcon } from "@/desk/hud/HudIcon"
import "@/desk/panels/player/account-panel.css"
import { useT, translate } from "@/i18n/messages"

type Choice = "keep-current" | "keep-osu"

/** 这页看的那次授权已经被别的标签页顶掉：不做任何操作，提示后让上层重新拉对比 */
const staleText = () => translate(getLocale(), "desk.player.bindStale")

const isStale = (reason: unknown) =>
  reason instanceof ApiError && reason.code === "bind_attempt_stale"

const KIND_LABEL: Record<AccountKind, string> = {
  get guest() {
    return translate(getLocale(), "desk.player.kindGuest2")
  },
  get email() {
    return translate(getLocale(), "desk.player.kindEmail2")
  },
  get osu() {
    return translate(getLocale(), "desk.player.osuAccount")
  },
}

const formatDate = (iso: string) => new Date(iso).toLocaleDateString("zh-CN")

function SummaryBox({
  tag,
  account,
}: {
  tag: string
  account: BindAccountSummary
}) {
  const t = useT()
  const rarity = account.bestRarity
    ? rarityName(account.bestRarity as Rarity, getLocale())
    : t("desk.player.none")
  return (
    <>
      <span className="hud-chip">{tag}</span>
      <b className="bind-side__name">{account.username}</b>
      <span className="bind-side__kind">{KIND_LABEL[account.kind]}</span>
      <dl className="hud-facts">
        <div>
          <dt>{t("desk.player.playerLevel")}</dt>
          <dd>
            Lv.{account.level}
            {account.tutorialDone ? "" : t("desk.player.tutorialUnfinished")}
          </dd>
        </div>
        <div>
          <dt>{t("desk.player.cardCount")}</dt>
          <dd>{t("desk.player.cardCountValue", { toLocaleString: account.cardCount.toLocaleString("en-US") })}</dd>
        </div>
        <div>
          <dt>{t("desk.player.topRarity")}</dt>
          <dd>{rarity}</dd>
        </div>
        <div>
          <dt>{t("desk.player.coins")}</dt>
          <dd>{account.coins.toLocaleString("en-US")}</dd>
        </div>
        <div>
          <dt>{t("desk.player.lastLogin")}</dt>
          <dd>{formatDate(account.lastSeenAt)}</dd>
        </div>
        <div>
          <dt>{t("desk.player.createdAt")}</dt>
          <dd>{formatDate(account.createdAt)}</dd>
        </div>
      </dl>
    </>
  )
}

/**
 * 绑定的 osu! 号已经有进度：左边是现在登录的账号，右边是那个 osu! 号，两块玻璃并排二选一。
 * 不合并；落选的一边封存，登不上，所以每个选择都要二次确认。
 */
export function BindChoice({
  pending,
  onResolved,
  onClosed,
  onStale,
}: {
  pending: PendingBind
  /** 选定并执行成功；登录态已经换成留下来的账号 */
  onResolved: (kept: Choice) => void
  /** 取消了，或者待确认已经失效（过期 / 两边账号变了） */
  onClosed: (message?: string) => void
  /** 页面上这次授权已被新的授权覆盖：上层重新拉待确认，换成当前真实的对比 */
  onStale: (message: string) => void
}) {
  const t = useT()
  const [confirming, setConfirming] = useState<Choice | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const { current, osu } = pending

  const stale = () => {
    playSfx("error")
    setConfirming(null)
    setError(staleText())
    onStale(staleText())
  }

  const run = async (choice: Choice) => {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      await resolveBind(pending.attemptId, choice)
      playSfx("success")
      onResolved(choice)
    } catch (reason) {
      if (isStale(reason)) {
        stale()
        return
      }
      playSfx("error")
      const message = reason instanceof Error ? reason.message : t("desk.player.actionFailed")
      if (
        reason instanceof ApiError &&
        (reason.code === "no_pending_bind" || reason.code === "bind_stale")
      ) {
        onClosed(message)
        return
      }
      setConfirming(null)
      setError(message)
    } finally {
      setBusy(false)
    }
  }

  const cancel = async () => {
    if (busy) return
    setBusy(true)
    try {
      await cancelBind(pending.attemptId)
    } catch (reason) {
      // 别的标签页又授权了一次：这页的取消不能把新的也取消掉，换成新的对比给玩家看
      if (isStale(reason)) {
        setBusy(false)
        stale()
        return
      }
      // 其它失败也无所谓：待确认 10 分钟后自己过期
    }
    setBusy(false)
    onClosed()
  }

  const side = (
    choice: Choice,
    keep: BindAccountSummary,
    drop: BindAccountSummary
  ) => {
    const dropText =
      choice === "keep-current"
        ? t("desk.player.keepCurrentWarn", { username: keep.username, osuUsername: pending.osuUsername, username2: drop.username, level: drop.level, cardCount: drop.cardCount })
        : t("desk.player.keepOsuWarn", { username: keep.username, username2: drop.username, level: drop.level, cardCount: drop.cardCount })
    return confirming === choice ? (
      <ConfirmBar
        danger
        busy={busy}
        confirmLabel={t("desk.player.confirmDiscardOther")}
        message={dropText}
        onCancel={() => setConfirming(null)}
        onConfirm={() => void run(choice)}
      />
    ) : (
      <button
        type="button"
        className="hud-btn hud-btn--primary hud-btn--block"
        disabled={busy || confirming !== null}
        onClick={() => {
          playSfx("click")
          setConfirming(choice)
        }}
      >
        {t("desk.player.keepThisAccount")}
      </button>
    )
  }

  return (
    <section className="bind" data-hud-backdrop>
      <div className="bind-intro hud-plate">
        <HudIcon name="link" />
        <p>
          {t("desk.player.bothHaveProgressA", { osuUsername: pending.osuUsername })}
          <b>{t("desk.player.cantMerge")}</b>{t("desk.player.bothHaveProgressB")}
        </p>
      </div>
      <div className="bind-sides">
        <div className="bind-side hud-plate">
          <SummaryBox tag={t("desk.player.currentAccountTag")} account={current} />
          {side("keep-current", current, osu)}
        </div>
        <span className="bind-sides__or" aria-hidden>
          {t("desk.player.pickOne")}
        </span>
        <div className="bind-side hud-plate">
          <SummaryBox tag={t("desk.player.existingOsuTag")} account={osu} />
          {side("keep-osu", osu, current)}
        </div>
      </div>
      <footer className="bind-foot hud-plate">
        {error && (
          <p className="bind-foot__error" role="alert">
            <HudIcon name="warn" />
            {error}
          </p>
        )}
        <p>
          {t("desk.player.archiveNote", { toLocaleTimeString: new Date(pending.expiresAt).toLocaleTimeString("zh-CN", {
            hour: "2-digit",
            minute: "2-digit",
          }) })}
        </p>
        <button
          type="button"
          className="hud-btn hud-btn--ghost hud-btn--sm"
          disabled={busy}
          onClick={() => void cancel()}
        >
          {t("desk.player.skipLink")}
        </button>
      </footer>
    </section>
  )
}
