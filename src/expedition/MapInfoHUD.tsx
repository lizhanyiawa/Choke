import type { CSSProperties } from "react"
import type { MapKind } from "@choke/shared/expedition/content"
import type { DifficultyStatus } from "@choke/shared/expedition/difficulty"
import type { ExpeditionView } from "@choke/shared/expedition/view"

import { ELEMENT_COLOR, formatMult } from "@/expedition/metrics"
import { elementName } from "@/i18n/labels"
import { mapName } from "@/i18n/maps"
import { useT } from "@/i18n/messages"

const MAP_KIND_LABEL: Record<MapKind, string> = {
  main: "主线",
  season: "赛季",
  weekly: "每周",
  daily: "每日",
}

const DIAL_RADIUS = 45
const DIAL_CIRC = 2 * Math.PI * DIAL_RADIUS

function dialDisplay(view: ExpeditionView): { eyebrow: string; code: string } {
  if (view.map.kind === "main") {
    const num = view.map.order ?? 0
    return { eyebrow: "CHAPTER", code: String(num).padStart(2, "0") }
  }
  if (view.map.kind === "daily") return { eyebrow: "DAILY", code: "日常" }
  if (view.map.kind === "weekly") return { eyebrow: "WEEKLY", code: "周常" }
  return { eyebrow: "SEASON", code: "赛季" }
}

/** 立体元素球内的纯白高辨识度矢量符号 */
export function ElementSymbol({ element }: { element: string }) {
  switch (element) {
    case "fire":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path
            fill="currentColor"
            d="M12.6 2.2c.3 2.5-1 4.2-2.4 5.7-1.2 1.3-2.2 2.4-2.2 4.3 0 1.3.7 2.4 1.8 3-.3-.9-.1-1.9.6-2.7.8-.9 1.7-1.7 1.9-3 1.4 1.1 2.4 2.8 2.4 4.7 0 .8-.2 1.6-.6 2.2 1.4-.9 2.3-2.4 2.3-4.2 0-2.6-1.5-4.8-3.8-6.4v.1c-.1-1.4-.2-2.5 0-3.7ZM12 21.5a6.5 6.5 0 0 1-6.5-6.5c0-3.1 1.9-5.3 3.6-7.1 1.3-1.4 2.4-2.7 2.6-4.7 0-.5.5-.8.9-.6 3.5 1.8 5.9 5.3 5.9 9.5A6.5 6.5 0 0 1 12 21.5Z"
          />
        </svg>
      )
    case "ice":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path
            fill="none"
            stroke="currentColor"
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M12 2.5v19M4.2 7l15.6 10M19.8 7 4.2 17M9.5 4.8 12 7l2.5-2.2M9.5 19.2 12 17l2.5 2.2M5.8 10.6 7.5 7.7 4.4 6.7M18.2 13.4 16.5 16.3l3.1 1M18.2 10.6 16.5 7.7l3.1-1M5.8 13.4 7.5 16.3l-3.1 1"
          />
        </svg>
      )
    case "earth":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path
            fill="currentColor"
            d="M12 2.5 4.5 9.2 7 20h10l2.5-10.8L12 2.5Zm0 2.9 5.1 4.6-1.9 7.8H8.8L6.9 10 12 5.4Z"
          />
          <path fill="currentColor" d="M12 7.4 8.6 10.8 10 16.8h4l1.4-6L12 7.4Z" opacity="0.88" />
        </svg>
      )
    case "thunder":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path fill="currentColor" d="M13.8 2.2 5.2 13h5.6l-1.6 8.8 9.6-11.2h-5.7l.7-8.4Z" />
        </svg>
      )
    case "light":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path
            fill="currentColor"
            d="m12 2 2.3 7.7L22 12l-7.7 2.3L12 22l-2.3-7.7L2 12l7.7-2.3L12 2Z"
          />
        </svg>
      )
    case "dark":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path
            fill="currentColor"
            d="M15.8 3.2a8.8 8.8 0 1 0 5 14.9 7.4 7.4 0 0 1-5-14.9ZM18.4 6.2l.8 1.8 1.8.8-1.8.8-.8 1.8-.8-1.8-1.8-.8 1.8-.8.8-1.8Z"
          />
        </svg>
      )
    case "metal":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path
            fill="currentColor"
            d="M12 2.5 4.2 6.8v7.6L12 21.5l7.8-7.1V6.8L12 2.5Zm0 3.2 4.6 2.6v4.6L12 17.2l-4.6-4.3V8.3L12 5.7Z"
          />
        </svg>
      )
    case "wood":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path
            fill="currentColor"
            d="M19.5 4.2c-6.8.3-12 4.4-13.2 10.6-.3 1.4-.2 2.8.1 4l1.9-1.9c.2-2.9 2.2-6.1 6-8.1-2.2 2.3-3.5 5-3.8 7.5l2.2.4c3.9-1 6.7-5 6.8-12.5ZM5.5 20.4l3.2-3.2-1.2-1.2-3.2 3.2 1.2 1.2Z"
          />
        </svg>
      )
    default:
      // physical: 双刃交锋
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path
            fill="currentColor"
            d="M4.2 4.2 9.4 6l8.6 8.6-2.4 2.4L7 8.4 4.2 4.2Zm15.6 0L17 8.4 8.4 17 6 14.6 14.6 6l5.2-1.8ZM5.5 18.5l2.4-2.4 1.6 1.6-2.4 2.4-1.6-1.6Zm13 0-1.6 1.6-2.4-2.4 1.6-1.6 2.4 2.4Z"
          />
        </svg>
      )
  }
}

/**
 * 左上角开放式科技 HUD（大屏扩容版）：
 * - 左圆环表盘：精密刻度内环 + 最外圈 SVG 星数进度弧 + 底缘嵌入 ★ got/max 徽标
 * - 第一行：模式分色标签 + 大号粗体地图名，下方品红发光底线左端直接切入圆盘外缘
 * - 第二行：独立斜切「威胁」浮条与「有利属性」立体发光元素球浮条
 */
export function MapInfoHUD({
  view,
  diff,
  threatBump,
}: {
  view: ExpeditionView
  diff: DifficultyStatus
  threatBump: number
}) {
  const t = useT()
  const { eyebrow, code } = dialDisplay(view)
  const starRatio = view.maxStars > 0 ? Math.max(0, Math.min(1, view.stars / view.maxStars)) : 0
  const dashOffset = DIAL_CIRC * (1 - starRatio)
  const favorable = view.favorableElements ?? []

  return (
    <aside className="xp-hud-tl" data-kind={view.map.kind} aria-label={mapName(view.mapId, view.map.name)}>
      {/* 左侧圆环表盘 + 最外圈星数进度弧 + 底缘正中 ★ 科技徽标 */}
      <div className="xp-hud-tl__dial-col">
        <div className="xp-hud-tl__dial">
          <svg className="xp-hud-tl__dial-svg" viewBox="0 0 100 100" aria-hidden="true">
            <circle className="xp-hud-tl__dial-ticks" cx="50" cy="50" r="37" />
            <circle className="xp-hud-tl__dial-track" cx="50" cy="50" r={DIAL_RADIUS} />
            {view.maxStars > 0 && (
              <circle
                className="xp-hud-tl__dial-arc"
                cx="50"
                cy="50"
                r={DIAL_RADIUS}
                strokeDasharray={DIAL_CIRC}
                strokeDashoffset={dashOffset}
              />
            )}
          </svg>
          <div className="xp-hud-tl__dial-inner">
            <span className="xp-hud-tl__dial-eyebrow">{eyebrow}</span>
            <strong className="xp-hud-tl__dial-code bk-num">{code}</strong>
          </div>
          {view.maxStars > 0 && (
            <div
              className="xp-hud-tl__star-badge bk-num"
              title={t("run.starsTitle", { got: view.stars, max: view.maxStars })}
            >
              <i>★</i>
              <span>
                {view.stars}/{view.maxStars}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* 右侧开放式 L 形两行结构 */}
      <div className="xp-hud-tl__main">
        {/* 第一行：分色模式胶囊 + 大号粗体名称，下方发光光束切入圆盘右侧外缘 */}
        <div className="xp-hud-tl__title-row">
          <span className="xp-hud-tl__kind" data-kind={view.map.kind}>
            {MAP_KIND_LABEL[view.map.kind]}
          </span>
          <h1 className="xp-hud-tl__name" title={mapName(view.mapId, view.map.name)}>
            {mapName(view.mapId, view.map.name)}
          </h1>
        </div>
        <div className="xp-hud-tl__rule" aria-hidden="true" />

        {/* 第二行：独立斜切科技浮条（威胁档位 + 有利属性立体元素球） */}
        <div className="xp-hud-tl__strips">
          <div
            className="xp-hud-tl__strip xp-threat--open"
            data-tutorial-id="run-threat"
            key={`threat-${threatBump}`}
            data-bump={threatBump > 0 || undefined}
            title={t("run.threatTip")}
            aria-label={t("run.threatAria", {
              tier: diff.tier,
              threat: diff.threat,
              hp: formatMult(diff.hpMult),
              loot: formatMult(diff.lootMult),
            })}
          >
            <span className="xp-hud-tl__strip-label">{t("run.threatLabel")}</span>
            <strong className="xp-hud-tl__strip-tier bk-num">{diff.tier}</strong>
            <span className="xp-threat__steps" aria-hidden>
              {Array.from({ length: diff.thresholds.length + 1 }, (_, i) => (
                <i key={i} data-on={i < diff.tier} data-current={i + 1 === diff.tier} />
              ))}
            </span>
          </div>

          {favorable.length > 0 && (
            <div className="xp-hud-tl__strip xp-hud-tl__favorable" aria-label="有利属性">
              <span className="xp-hud-tl__strip-label">有利属性</span>
              <div className="xp-hud-tl__orbs">
                {favorable.map((el) => (
                  <span
                    key={el}
                    className="xp-hud-tl__orb"
                    style={{ "--el-c": ELEMENT_COLOR[el] ?? "#94a3b8" } as CSSProperties}
                    title={elementName(el, t)}
                    aria-label={elementName(el, t)}
                  >
                    <ElementSymbol element={el} />
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </aside>
  )
}
