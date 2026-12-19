import { useEffect, useState, type CSSProperties } from "react"

import { playSfx } from "@/audio/sfx"
import { useFlat } from "@/flat/context"
import { localizeLockReason } from "@/i18n/maps"
import { useT } from "@/i18n/messages"
import { useNow } from "@/flat/ui/time"
import type { MapKind } from "@choke/shared/expedition/content"
import type { ExpeditionView } from "@choke/shared/expedition/view"

import { ActiveExpeditionBanner } from "./ActiveExpeditionBanner"
import { getChapterVisual, type ChapterVisual } from "./chapterThemes"
import type { MapListing } from "@/expedition/api"
import { ChapterAccordion, KIND_KEY } from "./ChapterAccordion"
import { Stars } from "./Stars"

export { Stars }

const KIND_ORDER: MapKind[] = ["main", "daily", "weekly", "season"]

interface LobbyProps {
  userId: string
  /** null = 还在读 */
  maps: MapListing[] | null
  mapsError: string | null
  onRetry: () => void
  /** 没结束的那一次（active / suspended） */
  current: ExpeditionView | null
  busy: boolean
  onResume: () => void
  onSettle: () => void
  /** 页面负责弹确认 */
  onAbandon: () => void
  onPick: (map: MapListing) => void
  onAmbientChange?: (visual: ChapterVisual | null, phase: "idle" | "exiting") => void
}

/** 选图大厅：顶部标题+经验池提示+分段切换；进行中横幅展示精确 HP 与已行进步数（不剧透总步数）；2 列宽卡网格 */
export function Lobby({
  maps,
  mapsError,
  onRetry,
  current,
  busy,
  onResume,
  onSettle,
  onAbandon,
  onPick,
  onAmbientChange,
}: LobbyProps) {
  const { notify } = useFlat()
  const t = useT()
  const now = useNow(30_000)
  const [kind, setKind] = useState<MapKind>("main")
  const [renderedKind, setRenderedKind] = useState<MapKind>("main")
  const [kindPhase, setKindPhase] = useState<"idle" | "exiting">("idle")
  const [tabSwitched, setTabSwitched] = useState(false)
  const [selectedByKind, setSelectedByKind] = useState<Partial<Record<MapKind, string>>>({})

  const kinds = KIND_ORDER.filter((k) => maps?.some((m) => m.kind === k))
  const active = kinds.includes(kind) ? kind : kinds[0]
  const shownKind = kinds.includes(renderedKind) ? renderedKind : active

  useEffect(() => {
    if (!active || active === renderedKind) return
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
    if (reduced) {
      const t = window.setTimeout(() => {
        setRenderedKind(active)
        setKindPhase("idle")
      }, 0)
      return () => window.clearTimeout(t)
    }
    const start = window.setTimeout(() => setKindPhase("exiting"), 0)
    const swap = window.setTimeout(() => {
      setTabSwitched(true)
      setRenderedKind(active)
      setKindPhase("idle")
    }, 220)
    return () => {
      window.clearTimeout(start)
      window.clearTimeout(swap)
    }
  }, [active, renderedKind])

  const shown = maps && shownKind ? maps.filter((m) => m.kind === shownKind) : []
  const savedSelected = shownKind ? selectedByKind[shownKind] : undefined
  // 默认优先选中第一张「可出征且未首通」的地图，其次第一张可出征的地图
  const selectedId =
    shown.length === 0
      ? ""
      : savedSelected && shown.some((m) => m.id === savedSelected)
        ? savedSelected
        : (shown.find((m) => m.startable && m.clears === 0)?.id ??
          shown.find((m) => m.startable)?.id ??
          shown[0].id)

  const selectedIndex = Math.max(0, shown.findIndex((m) => m.id === selectedId))
  const selectedMap = shown[selectedIndex] ?? shown[0]
  const activeVisual = selectedMap ? getChapterVisual(selectedMap, selectedIndex) : null

  useEffect(() => {
    onAmbientChange?.(activeVisual, kindPhase)
  }, [activeVisual, kindPhase, onAmbientChange])

  // 这一屏唯一的粉色主按钮：有横幅时在横幅上；没有横幅时给第一张能开始的图
  const primaryId = current ? null : (shown.find((m) => m.startable)?.id ?? null)

  return (
    <div
      className="fl-page xp-lobby"
      data-has-banner={current ? "" : undefined}
      data-tab-switched={tabSwitched ? "" : undefined}
      style={
        activeVisual
          ? ({
              "--xp-acc-ambient-1": activeVisual.ambientPrimary,
              "--xp-acc-ambient-2": activeVisual.ambientSecondary,
              "--xp-acc-accent": activeVisual.accentHex,
            } as CSSProperties)
          : undefined
      }
    >
      <h1 className="sr-only">{t("exp.lobby.title")}</h1>
      {active !== undefined && maps && (
        <header className="xp-lobby__head">
          <div className="xp-tabs" role="group" aria-label={t("exp.lobby.tabs")}>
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
                  <span>{t(KIND_KEY[k])}</span>
                  <small className="bk-num">{maps.filter((m) => m.kind === k).length}</small>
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
              {t("exp.lobby.retry")}
            </button>
          </div>
        ) : (
          <div className="xp-lobby__loading" role="status" aria-label={t("exp.lobby.loadingAria")}>
            <span className="bk-note">{t("exp.lobby.loading")}</span>
          </div>
        )
      ) : active === undefined ? (
        <div className="bk-empty">{t("exp.lobby.empty")}</div>
      ) : (
        <ChapterAccordion
          key={shownKind}
          maps={shown}
          phase={kindPhase}
          selectedId={selectedId}
          now={now}
          blocked={current !== null}
          busy={busy}
          primaryId={primaryId}
          onSelect={(map) =>
            setSelectedByKind((prev) => ({
              ...prev,
              [map.kind]: map.id,
            }))
          }
          onPick={onPick}
          onLockedAttempt={(map) => {
            notify(localizeLockReason(map.lockedReason ?? "") || t("exp.lobby.prereq"), "error")
          }}
        />
      )}
    </div>
  )
}
