import { useState } from "react"

import { playSfx } from "@/audio/sfx"
import type { Notify } from "@/flat/context"
import type { MapListing } from "@/expedition/api"
import { useNow } from "@/flat/ui/time"
import type { MapKind } from "@choke/shared/expedition/content"
import type { ExpeditionView } from "@choke/shared/expedition/view"

import { ActiveExpeditionBanner } from "@/expedition/ActiveExpeditionBanner"
import { ChapterAccordion } from "./ChapterAccordion"

import "./lobby.css"
import { useT, translate } from "@/i18n/messages"
import { getLocale } from "@/i18n/locale"

const KIND_LABEL: Record<MapKind, string> = {
  get main() {
    return translate(getLocale(), "desk.expedition.kindMain")
  },
  get daily() {
    return translate(getLocale(), "desk.expedition.kindDaily")
  },
  get weekly() {
    return translate(getLocale(), "desk.expedition.kindWeekly")
  },
  get season() {
    return translate(getLocale(), "desk.expedition.kindSeason")
  },
}
const KIND_ORDER: MapKind[] = ["main", "daily", "weekly", "season"]

interface LobbyProps {
  notify: Notify
  maps: MapListing[] | null
  mapsError: string | null
  onRetry: () => void
  current: ExpeditionView | null
  busy: boolean
  onResume: () => void
  onSettle: () => void
  onAbandon: () => void
  onPick: (map: MapListing) => void
  compact?: boolean
}

/** 选图大厅：顶部标题+经验池提示+分段切换；进行中横幅展示精确 HP 与已行进步数（不剧透总步数）；2 列宽卡网格 */
export function Lobby({
  notify,
  maps,
  mapsError,
  onRetry,
  current,
  busy,
  onResume,
  onSettle,
  onAbandon,
  onPick,
  compact = false,
}: LobbyProps) {
  const t = useT()
  const now = useNow(30_000)
  const [kind, setKind] = useState<MapKind>("main")
  const [selectedByKind, setSelectedByKind] = useState<
    Partial<Record<MapKind, string>>
  >({})

  const kinds = KIND_ORDER.filter((k) => maps?.some((m) => m.kind === k))
  const active = kinds.includes(kind) ? kind : kinds[0]
  const shown = maps && active ? maps.filter((m) => m.kind === active) : []
  const savedSelected = active ? selectedByKind[active] : undefined
  // 默认优先选中第一张「可出征且未首通」的地图，其次第一张可出征的地图
  const selectedId =
    shown.length === 0
      ? ""
      : savedSelected && shown.some((m) => m.id === savedSelected)
        ? savedSelected
        : (shown.find((m) => m.startable && m.clears === 0)?.id ??
          shown.find((m) => m.startable)?.id ??
          shown[0].id)

  // 这一屏唯一的粉色主按钮：有横幅时在横幅上；没有横幅时给第一张能开始的图
  const primaryId = current
    ? null
    : (shown.find((m) => m.startable)?.id ?? null)

  return (
    <div className="fl-page xp-lobby">
      <h1 className="sr-only">{t("desk.expedition.title")}</h1>
      {active !== undefined && maps && (
        <header className="xp-lobby__head">
          <div className="xp-tabs" role="group" aria-label={t("desk.expedition.mapTabsAria")}>
            {kinds.map((k, idx) => (
              <span key={k} className="xp-tabs__item">
                {idx > 0 && <i className="xp-tabs__sep" aria-hidden="true" />}
                <button
                  type="button"
                  className="xp-tabs__btn"
                  aria-pressed={k === active}
                  onClick={() => {
                    if (k !== active) {
                      playSfx("tab")
                      setKind(k)
                    }
                  }}
                >
                  <span>{KIND_LABEL[k]}</span>
                  <small className="bk-num">
                    {maps.filter((m) => m.kind === k).length}
                  </small>
                </button>
              </span>
            ))}
          </div>
        </header>
      )}

      {current && (
        <ActiveExpeditionBanner
          view={current}
          busy={busy}
          onResume={onResume}
          onSettle={onSettle}
          onAbandon={onAbandon}
          onDue={onRetry}
        />
      )}

      {maps === null ? (
        mapsError !== null ? (
          <div className="bk-empty" role="alert">
            <span className="bk-error">{mapsError}</span>
            <button type="button" className="bk-btn" onClick={onRetry}>
              {t("desk.expedition.retry")}
            </button>
          </div>
        ) : (
          <div
            className="xp-lobby__loading"
            role="status"
            aria-label={t("desk.expedition.loadingMapsAria")}
          >
            <div className="xp-skeleton xp-skeleton--tabs" />
            <div className="xp-maps">
              {[0, 1, 2, 3].map((index) => (
                <div className="xp-skeleton" key={index} />
              ))}
            </div>
          </div>
        )
      ) : active === undefined ? (
        <div className="bk-empty">{t("desk.expedition.noMaps")}</div>
      ) : (
        <ChapterAccordion
          key={active}
          maps={shown}
          selectedId={selectedId}
          now={now}
          blocked={current !== null}
          busy={busy}
          primaryId={primaryId}
          onSelect={(map) =>
            setSelectedByKind((prev) => ({ ...prev, [map.kind]: map.id }))
          }
          onPick={onPick}
          onLockedAttempt={(map) =>
            notify(map.lockedReason ?? t("desk.expedition.prereqNotMet"), "error")
          }
          compact={compact}
        />
      )}
    </div>
  )
}
