import { useEffect, useId, useRef, type ReactNode } from "react"
import { createPortal } from "react-dom"

import { HudIcon, type HudIconName } from "@/desk/hud/HudIcon"
import type { MailAttachmentLine } from "@choke/shared/mail"
import { useT } from "@/i18n/messages"

export const REWARD_ICON: Record<MailAttachmentLine["kind"], HudIconName> = {
  coins: "coin",
  essence: "essence",
  playerExp: "level",
  item: "gem",
  pack: "packs",
  card: "album",
}

/** 奖励已经到账，此处只确认并展示明细。 */
export function RewardDialog({ children, onClose }: {
  children: ReactNode
  onClose: () => void
}) {
  const t = useT()
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    dialog.showModal()
    return () => {
      dialog.close()
      if (document.activeElement === document.body) {
        document.querySelector<HTMLElement>('[data-panel="quests"] .hud-window')?.focus({ preventScroll: true })
      }
    }
  }, [])

  return createPortal(
    <dialog
      ref={ref}
      className="hud qb-reward-dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
    >
      <h2 id={titleId}><HudIcon name="check" />{t("desk.quests.claimed")}</h2>
      {children}
      <button type="button" className="hud-btn hud-btn--sm hud-btn--primary" onClick={onClose}>
        {t("desk.quests.ok")}
      </button>
    </dialog>,
    document.body,
  )
}
