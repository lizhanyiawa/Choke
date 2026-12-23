import { forwardRef, useEffect, useImperativeHandle, useRef, useState, type CSSProperties } from "react"
import { createPortal } from "react-dom"

import "./hp-drain-pillar.css"

export const DRAIN_PILLAR_CONFIG = {
  /** 总动画时长 (ms)：0~180ms 扫切冲天，180~300ms 顶天贯穿，300~560ms 外缘→内缘擦除收束 */
  totalDurMs: 560,
  /** 小伤害时的最小可见宽度下限 (px) */
  minWidthPx: 10,
  maxActive: 6,
} as const

export interface HpDrainInput {
  side: "boss" | "party"
  /** 扣血前血量百分比 0~100 */
  pctBefore: number
  /** 扣血后血量百分比 0~100 */
  pctAfter: number
  /** 对应的 BentGauge SVG 元素 */
  gaugeEl: Element | null | undefined
}

export interface HpDrainPillarHandle {
  spawn: (input: HpDrainInput) => void
  clear: () => void
}

interface PillarItem {
  id: number
  dir: "rtl" | "ltr"
  leftPx: number
  widthPx: number
  heightPx: number
}

/**
 * 兰斯10 灵魂级「扣血联动冲天光柱」：
 * - 水平锚点直接绑定 BentGauge 真实扣血区间 (outerEdge -> innerEdge)
 * - 底端贴合血条，顶端贯穿至浏览器屏幕最顶部 (y = 0)
 * - 4 拍运动：外缘→内缘扫切点燃冲天 -> 顶天纯白+羽化红粉贯穿 -> 再次沿 outerEdge→innerEdge 剥离擦除
 */
export const HpDrainPillar = forwardRef<HpDrainPillarHandle>(function HpDrainPillar(_, ref) {
  const [pillars, setPillars] = useState<PillarItem[]>([])
  const nextIdRef = useRef(1)
  const timersRef = useRef(new Set<number>())

  useEffect(() => {
    const timers = timersRef.current
    return () => {
      timers.forEach((id) => window.clearTimeout(id))
      timers.clear()
    }
  }, [])

  useImperativeHandle(
    ref,
    () => ({
      spawn({ side, pctBefore, pctAfter, gaugeEl }: HpDrainInput) {
        const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false
        if (reduce || !gaugeEl || pctBefore <= pctAfter) return

        const rect = gaugeEl.getBoundingClientRect()
        if (rect.width <= 0 || rect.height <= 0) return

        const clampPct = (v: number) => Math.max(0, Math.min(100, v))
        const p0 = clampPct(pctBefore)
        const p1 = clampPct(pctAfter)

        // boss 左向右填充 (x = 4..448)；party 右向左填充 (x = 456..12)
        const xAt = (pct: number) =>
          side === "boss"
            ? rect.left + rect.width * ((4 + (444 * pct) / 100) / 460)
            : rect.left + rect.width * ((456 - (444 * pct) / 100) / 460)

        const outerEdge = xAt(p0)
        const innerEdge = xAt(p1)
        const dir: "rtl" | "ltr" = side === "boss" ? "rtl" : "ltr"

        const rawWidth = Math.abs(outerEdge - innerEdge)
        const widthPx = Math.max(DRAIN_PILLAR_CONFIG.minWidthPx, rawWidth)
        const leftPx =
          rawWidth >= DRAIN_PILLAR_CONFIG.minWidthPx
            ? Math.min(outerEdge, innerEdge)
            : dir === "rtl"
              ? innerEdge
              : innerEdge - widthPx

        // 底端严格限制在血条中轴/上沿（不向下穿透血条延伸到 AP 槽区域）
        const yRatio = side === "boss" ? (p1 > 58 ? 0.24 : 0.48) : p1 > 44 ? 0.24 : 0.48
        const heightPx = Math.max(80, rect.top + rect.height * yRatio)
        const id = nextIdRef.current++

        setPillars((prev) => [
          ...prev.slice(-(DRAIN_PILLAR_CONFIG.maxActive - 1)),
          { id, dir, leftPx, widthPx, heightPx },
        ])

        const t = window.setTimeout(() => {
          timersRef.current.delete(t)
          setPillars((prev) => prev.filter((p) => p.id !== id))
        }, DRAIN_PILLAR_CONFIG.totalDurMs + 40)
        timersRef.current.add(t)
      },

      clear() {
        timersRef.current.forEach((id) => window.clearTimeout(id))
        timersRef.current.clear()
        setPillars([])
      },
    }),
    [],
  )

  if (pillars.length === 0) return null

  return createPortal(
    <div className="hp-drain-layer" aria-hidden="true">
      {pillars.map((p) => (
        <div
          key={p.id}
          className="hp-drain-pillar"
          data-dir={p.dir}
          style={
            {
              left: `${Math.round(p.leftPx)}px`,
              width: `${Math.round(p.widthPx)}px`,
              height: `${Math.round(p.heightPx)}px`,
              "--hdp-dur": `${DRAIN_PILLAR_CONFIG.totalDurMs}ms`,
            } as CSSProperties
          }
        >
          <i className="hp-drain-pillar__glow" />
          <i className="hp-drain-pillar__core" />
          <i className="hp-drain-pillar__flare" />
        </div>
      ))}
    </div>,
    document.body,
  )
})
