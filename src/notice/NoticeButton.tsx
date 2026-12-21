import { LuMegaphone } from "react-icons/lu"

import { HoverTip } from "@/components/HoverTip"
import { useT } from "@/i18n/messages"

import { openNotice, useNoticeState } from "./store"

/**
 * 扁平顶栏的「公告」键：样式整套借邮箱键（desk-mail-button），这样斜切底框、窄屏收成图标都不用另写；
 * 有没看过的公告或新版本时右上角亮一个小圆点，点开完整列表后熄掉。
 */
export function NoticeButton({ ownerId }: { ownerId: string | null }) {
  const t = useT()
  const { unread } = useNoticeState(ownerId)
  const label = unread ? t("notice.buttonUnread") : t("notice.buttonTip")
  return (
    <HoverTip tip={t("notice.buttonTip")} side="bottom">
      <button
        type="button"
        className="desk-button desk-mail-button desk-notice-button"
        aria-label={label}
        onClick={() => openNotice("full", ownerId)}
      >
        <LuMegaphone className="desk-mail-button__icon" aria-hidden /> {t("notice.button")}
        {unread && <span className="desk-mail-button__badge desk-notice-button__dot" aria-hidden />}
      </button>
    </HoverTip>
  )
}
