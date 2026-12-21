import { useEffect, useRef, type CSSProperties } from "react"
import {
  FiAward,
  FiCheckCircle,
  FiChevronLeft,
  FiChevronRight,
  FiClock,
  FiLock,
  FiShield,
  FiTarget,
  FiUsers,
} from "react-icons/fi"

import { playSfx } from "@/audio/sfx"
import type { MapListing } from "@/expedition/api"
import { ChapterBackdropSvg } from "@/expedition/ChapterBackdropSvg"
import type { MapKind } from "@choke/shared/expedition/content"

import { getChapterVisual } from "./chapterThemes"
import { Stars } from "@/expedition/Stars"
import { endsWithinHour, remainingText } from "./util"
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

interface ChapterAccordionProps {
  maps: MapListing[]
  selectedId: string
  now: number
  blocked: boolean
  busy: boolean
  primaryId: string | null
  onSelect: (map: MapListing) => void
  onPick: (map: MapListing) => void
  onLockedAttempt?: (map: MapListing) => void
  compact?: boolean
}

/**
 * 远征章节手风琴展示台：
 * - 桌面端横向展开/收起（左/右方向键或点击竖条切换）
 * - 移动端自动切换为纵向手风琴
 * - 不在条带内部使用 backdrop-blur，过渡属性仅限定 flex-grow/边框/阴影，保证 60fps
 */
export function ChapterAccordion({
  maps,
  selectedId,
  now,
  blocked,
  busy,
  primaryId,
  onSelect,
  onPick,
  onLockedAttempt,
  compact = false,
}: ChapterAccordionProps) {
  const t = useT()
  const scrollerRef = useRef<HTMLDivElement>(null)
  const selectedRef = useRef<HTMLDivElement>(null)
  const selectedIndex = Math.max(
    0,
    maps.findIndex((m) => m.id === selectedId)
  )
  const selectedMap = maps[selectedIndex] ?? maps[0]

  const stepChapter = (delta: number) => {
    if (maps.length <= 1) return
    const nextIdx = (selectedIndex + delta + maps.length) % maps.length
    playSfx("select")
    onSelect(maps[nextIdx])
  }

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (maps.length <= 1) return
      const target = e.target as HTMLElement | null
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return
      }
      if (document.querySelector(".fl-dialog-backdrop")) return
      if (e.key === "ArrowLeft") {
        e.preventDefault()
        const nextIdx = (selectedIndex - 1 + maps.length) % maps.length
        playSfx("select")
        onSelect(maps[nextIdx])
      } else if (e.key === "ArrowRight") {
        e.preventDefault()
        const nextIdx = (selectedIndex + 1) % maps.length
        playSfx("select")
        onSelect(maps[nextIdx])
      }
    }
    // 扁平大厅接整页快捷键；浮动大厅只接本窗口的方向键，不抢桌面物件或卡册焦点。
    const host = compact
      ? scrollerRef.current?.closest<HTMLElement>(".hud-window")
      : null
    if (host) {
      host.addEventListener("keydown", onKeyDown)
      return () => host.removeEventListener("keydown", onKeyDown)
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [maps, selectedIndex, onSelect, compact])

  useEffect(() => {
    const scroller = scrollerRef.current
    const el = selectedRef.current
    if (!scroller || !el || scroller.scrollWidth <= scroller.clientWidth) return
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches
    const align = () =>
      el.scrollIntoView({
        behavior: reduced ? "auto" : "smooth",
        inline: "center",
        block: "nearest",
      })
    align()
    if (reduced) return
    const timer = window.setTimeout(align, 220)
    return () => window.clearTimeout(timer)
  }, [selectedId])

  if (!selectedMap) return null

  const activeVisual = getChapterVisual(selectedMap, selectedIndex)

  return (
    <div
      className="xp-acc-wrap"
      style={
        {
          "--xp-acc-ambient-1": activeVisual.ambientPrimary,
          "--xp-acc-ambient-2": activeVisual.ambientSecondary,
          "--xp-acc-accent": activeVisual.accentHex,
        } as CSSProperties
      }
    >
      {/* 轻量级径向渐变氛围层（无 GPU blur 滤镜开销） */}
      {!compact && <div className="xp-acc-ambient" aria-hidden="true" />}

      <div className="xp-acc-stage">
        {maps.length > 1 && (
          <button type="button" className="xp-acc-side-btn is-prev" aria-label={t("desk.expedition.prevChapter")} onClick={() => stepChapter(-1)}><FiChevronLeft /></button>
        )}

        <div
          className="xp-acc"
          ref={scrollerRef}
          role="listbox"
          aria-label={t("desk.expedition.chapterListAria")}
          onWheel={compact ? undefined : (e) => {
            const el = scrollerRef.current
            if (!el || el.scrollWidth <= el.clientWidth) return
            if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && e.deltaY !== 0) {
              e.preventDefault()
              el.scrollLeft += e.deltaY
            }
          }}
        >
          <div
            className="xp-acc__track"
            style={compact ? ({ "--xd-spines": maps.length - 1 } as CSSProperties) : undefined}
          >
            {maps.map((map, idx) => {
              const visual = getChapterVisual(map, idx)
              const isSelected = map.id === selectedMap.id
              const isLocked = !map.startable
              const isCleared = map.clears > 0
              const periodic = map.kind === "daily" || map.kind === "weekly"
              const isPrimary =
                !blocked &&
                (map.id === primaryId ||
                  (isSelected && map.startable && primaryId !== null))

              return (
                <div
                  key={map.id}
                  ref={isSelected ? selectedRef : undefined}
                  role="option"
                  aria-selected={isSelected}
                  tabIndex={0}
                  data-selected={isSelected ? "" : undefined}
                  data-locked={isLocked ? "" : undefined}
                  data-kind={map.kind}
                  style={
                    {
                      "--xp-strip-accent": visual.accentHex,
                      "--xp-strip-soft": visual.accentSoft,
                      "--xp-strip-border": visual.accentBorder,
                    } as CSSProperties
                  }
                  className="xp-acc__item"
                  onClick={() => {
                    if (!isSelected) {
                      playSfx("select")
                      onSelect(map)
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault()
                      if (!isSelected) {
                        playSfx("select")
                        onSelect(map)
                      } else if (!isLocked && !blocked && !busy) {
                        playSfx("click")
                        onPick(map)
                      } else if (isLocked) {
                        playSfx("deny")
                        onLockedAttempt?.(map)
                      }
                    }
                  }}
                >
                      <div className="xp-acc__glow" aria-hidden="true" />
                      <div className="xp-acc__rim" aria-hidden="true" />
                      <div className="xp-acc__backdrop" aria-hidden="true">
                        <ChapterBackdropSvg
                          variant={visual.waveformVariant}
                          accentHex={visual.accentHex}
                        />
                      </div>
                      <div
                        className={`xp-acc__watermark ${visual.watermark.length >= 5 ? "is-long" : ""}`}
                        aria-hidden
                      >
                        {visual.watermark}
                      </div>
                      <div className="xp-acc__scrim" aria-hidden="true" />

                    <div className="xp-acc__collapsed" aria-hidden={compact && isSelected ? true : undefined}>
                      <div className="xp-acc__collapsed-top">
                        {isLocked ? (
                          <span
                            className="xp-acc__lock-badge"
                            aria-label={t("desk.expedition.locked")}
                          >
                            <FiLock />
                          </span>
                        ) : (
                          <span className="xp-acc__code bk-num">
                            {visual.code}
                          </span>
                        )}
                        {isLocked && (
                          <span className="xp-acc__code is-locked bk-num">
                            {visual.code}
                          </span>
                        )}
                      </div>
                      <div className="xp-acc__collapsed-mid">
                        <span className="xp-acc__vtitle">
                          {visual.shortTitle}
                        </span>
                      </div>
                      <div className="xp-acc__collapsed-bot">
                        {isCleared ? (
                          <span className="xp-acc__pill is-clear">
                            <FiCheckCircle />
                            {t("desk.expedition.firstClearDone")}
                          </span>
                        ) : !isLocked ? (
                          <span className="xp-acc__pill is-playable">
                            <span className="xp-acc__pulse" aria-hidden="true" />
                            {t("desk.expedition.available")}
                          </span>
                        ) : (
                          <span className="xp-acc__pill is-locked">{t("desk.expedition.locked")}</span>
                        )}
                      </div>
                    </div>

                  {/* ==================== 展开态主展示卡 ==================== */}
                    <div className="xp-acc__expanded" inert={compact && !isSelected}>
                      {/* 顶部信息条 */}
                      <div className="xp-acc__head">
                        <div className="xp-acc__tags">
                          <span className="xp-acc__tag xp-acc__tag--kind">
                            [{KIND_LABEL[map.kind]}]
                          </span>
                          <span className="xp-acc__tag xp-acc__tag--code bk-num">
                            {visual.code}
                          </span>
                          {map.maxStars > 0 && (
                            <span className="xp-acc__tag xp-acc__tag--stars">
                              <Stars got={map.bestStars} total={map.maxStars} />
                            </span>
                          )}
                          {isCleared ? (
                            <span className="xp-acc__tag xp-acc__tag--clear">
                              <FiCheckCircle />
                              <span>{t("desk.expedition.firstClearTimes", { clears: map.clears })}</span>
                            </span>
                          ) : (
                            <span className="xp-acc__tag xp-acc__tag--first">
                              {t("desk.expedition.firstClearRewardPending")}
                            </span>
                          )}
                          {periodic && (
                            <span
                              className="xp-acc__tag xp-acc__tag--reset"
                              data-soon={
                                endsWithinHour(map.endsAt, now) ? "" : undefined
                              }
                            >
                              <FiClock />
                              <span>
                                {t("desk.expedition.periodTimeLeft", { endsAt: remainingText(map.endsAt, now) })}
                              </span>
                            </span>
                          )}
                        </div>

                        {map.objectiveCount > 0 && (
                          <div
                            className="xp-acc__obj bk-num"
                            title={t("desk.expedition.objectiveProgress")}
                          >
                            <FiTarget />
                            <span>{t("desk.expedition.objectives")}</span>
                            <b>
                              {map.bestObjectives}/{map.objectiveCount}
                            </b>
                          </div>
                        )}
                      </div>

                      {/* 下半区核心内容 */}
                      <div className="xp-acc__body">
                        <div className="xp-acc__title-group">
                          <h2 className="xp-acc__title">{map.name}</h2>
                          {map.summary && (
                            <p className="xp-acc__summary">{map.summary}</p>
                          )}
                        </div>

                        {/* 数据胶囊行 */}
                        <div className="xp-acc__capsules">
                          <div className="xp-acc__cap">
                            <FiUsers className="xp-acc__cap-ico is-cyan" />
                            <span className="xp-acc__cap-k">{t("desk.expedition.team")}</span>
                            <b className="bk-num">
                              {t("desk.expedition.deckAndSlots", { deckSize: map.deckSize, maxSlots: map.maxSlots })}
                            </b>
                          </div>
                          <div className="xp-acc__cap">
                            <FiShield className="xp-acc__cap-ico is-rose" />
                            <span className="xp-acc__cap-k">{t("desk.expedition.battles")}</span>
                            <b className="bk-num">{t("desk.expedition.fightsCount", { fights: map.fights })}</b>
                          </div>
                          <div className="xp-acc__cap">
                            <FiAward className="xp-acc__cap-ico is-amber" />
                            <span className="xp-acc__cap-k">{t("desk.expedition.clears")}</span>
                            <b className="bk-num">{t("desk.expedition.clearsCount", { clears: map.clears })}</b>
                          </div>
                        </div>

                        {/* 底部操作行 */}
                        <div className="xp-acc__foot">
                          <div className="xp-acc__foot-info">
                            {isLocked ? (
                              <span className="xp-acc__lock-msg">
                                <FiLock />
                                <span>
                                  {map.lockedReason ?? t("desk.expedition.cantSetOut")}
                                </span>
                              </span>
                            ) : blocked ? (
                              <span className="xp-acc__lock-msg">
                                {t("desk.expedition.ongoingBlocked")}
                              </span>
                            ) : (
                              <span className="xp-acc__ready-hint">
                                {t("desk.expedition.prepHint")}
                              </span>
                            )}
                          </div>

                          {isLocked ? (
                            <button
                              type="button"
                              className="bk-btn xp-acc__cta is-locked"
                              onClick={(e) => {
                                e.stopPropagation()
                                playSfx("deny")
                                onLockedAttempt?.(map)
                              }}
                            >
                              <FiLock />
                              <span>{map.lockedReason ?? t("desk.expedition.notUnlockedYet")}</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              className={`bk-btn xp-acc__cta ${isPrimary ? "bk-btn--main" : ""}`}
                              disabled={blocked || busy}
                              title={blocked ? t("desk.expedition.finishOngoingFirst") : undefined}
                              onClick={(e) => {
                                e.stopPropagation()
                                playSfx("click")
                                onPick(map)
                              }}
                            >
                              <FiShield />
                              <span>{t("desk.expedition.prepareExpedition")}</span>
                              <FiChevronRight />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                </div>
              )
            })}
          </div>
        </div>
        {maps.length > 1 && (
          <button type="button" className="xp-acc-side-btn is-next" aria-label={t("desk.expedition.nextChapter")} onClick={() => stepChapter(1)}><FiChevronRight /></button>
        )}
      </div>
      {compact && (
        <div className="xp-acc-foot">
          <span>
            {t("desk.expedition.chapterKeyHint", { selectedIndex: selectedIndex + 1, length: maps.length })}
          </span>
        </div>
      )}
    </div>
  )
}
