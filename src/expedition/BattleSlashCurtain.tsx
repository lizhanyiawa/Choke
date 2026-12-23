import { useEffect, useRef } from "react"
import { createPortal } from "react-dom"

export type BattleSlashTone = "normal" | "elite" | "boss"
export type BattleSlashPhase = "closing" | "opening"

export interface BattleSlashProps {
  phase: BattleSlashPhase
  tone: BattleSlashTone
  step: number
  title: string
  subtitle?: string
  ready: boolean
  /** 预留音效回调：斜切刀幕扫入时 */
  onSlash?: () => void
  /** 预留音效回调：「战斗开始」砸落定格时 */
  onImpact?: () => void
  /** 预留音效回调：双门控满足、斜拉门拉开揭示战斗时 */
  onReveal?: () => void
}

/**
 * 科技音游风斜拉门「准备战斗」转场覆盖层：
 * - 三层错速宽幅斜切面板从左向右合拢，前缘带粗壮主题发光刃口线（普通战青蓝 / 精英战玫粉 / Boss 暗红）
 * - 极淡背景氛围缩圈与居中「准备战斗」砸落定格 + 霓虹加载细条；双门控满足后向右拉开揭示战前准备舞台
 */
export function BattleSlashCurtain({
  phase,
  tone,
  step,
  title,
  subtitle,
  ready,
  onSlash,
  onImpact,
  onReveal,
}: BattleSlashProps) {
  const slashCalled = useRef(false)
  const impactTimer = useRef<number | null>(null)
  const revealCalled = useRef(false)

  useEffect(() => {
    if (!slashCalled.current) {
      slashCalled.current = true
      onSlash?.()
    }
    impactTimer.current = window.setTimeout(() => {
      impactTimer.current = null
      onImpact?.()
    }, 360)
    return () => {
      if (impactTimer.current !== null) {
        window.clearTimeout(impactTimer.current)
        impactTimer.current = null
      }
    }
  }, [onSlash, onImpact])

  useEffect(() => {
    if (phase === "opening" && !revealCalled.current) {
      revealCalled.current = true
      onReveal?.()
    }
  }, [phase, onReveal])

  const stepText = String(step).padStart(2, "0")

  return createPortal(
    <div
      className="xp-slash-curtain"
      data-phase={phase}
      data-tone={tone}
      data-ready={ready ? "true" : undefined}
      role="status"
      aria-live="assertive"
      aria-label={`准备战斗：${title}`}
    >
      {/* 三层错速宽幅斜切面板：深浅块面切割 + 粗壮高光刃口 */}
      <div className="xp-slash-blade xp-slash-blade--back" aria-hidden="true" />
      <div className="xp-slash-blade xp-slash-blade--mid" aria-hidden="true">
        <div className="xp-slash-blade__edge xp-slash-blade__edge--sub" />
      </div>
      <div className="xp-slash-blade xp-slash-blade--front" aria-hidden="true">
        <div className="xp-slash-blade__ring" />
        <div className="xp-slash-blade__edge" />
      </div>

      {/* 合拢瞬间横向光闪 */}
      <div className="xp-slash-flash" aria-hidden="true" />

      {/* 居中「战斗开始」砸落定格 + 引导眉标 + 关卡名与霓虹加载细条 */}
      <div className="xp-slash-center">
        <div className="xp-slash-eyebrow bk-num">ENGAGE // STEP {stepText}</div>
        <div className="xp-slash-title-wrap">
          <strong className="xp-slash-title" data-text="准备战斗">
            准备战斗
          </strong>
        </div>
        <div className="xp-slash-meta">
          <span className="xp-slash-node">{title}</span>
          {subtitle && <span className="xp-slash-sub">{subtitle}</span>}
        </div>
        <div className="xp-slash-loader" aria-hidden="true">
          <i className="xp-slash-loader__fill" />
        </div>
      </div>
    </div>,
    document.body,
  )
}
