import { useId, useState, type ReactNode } from "react"

import { ReadoutTip } from "./BattleReadouts"

/**
 * 舞台里的说明气泡：代替原生 title，悬停 / 键盘聚焦时显示，样式与其它战斗提示一致。
 * 包一层 inline-flex 的外壳当锚点，里面的按钮、徽章不用改。
 */
export function Tip({ text, children, className }: { text: ReactNode; children: ReactNode; className?: string }) {
  const id = useId()
  const [hover, setHover] = useState<{ anchor: HTMLElement; pointer: { x: number; y: number } } | null>(null)
  const [focus, setFocus] = useState<HTMLElement | null>(null)
  const anchor = hover?.anchor ?? focus
  return (
    <span
      className={`battle-tip${className ? ` ${className}` : ""}`}
      aria-describedby={anchor ? id : undefined}
      onMouseEnter={event => setHover({ anchor: event.currentTarget, pointer: { x: event.clientX, y: event.clientY } })}
      onMouseLeave={() => setHover(null)}
      onFocus={event => {
        if (event.target instanceof HTMLElement && event.target.matches(":focus-visible")) {
          setFocus(event.currentTarget)
        }
      }}
      onBlur={() => setFocus(null)}
    >
      {children}
      {anchor && (
        <ReadoutTip id={id} anchor={anchor} pointer={hover?.pointer}>
          <span>{text}</span>
        </ReadoutTip>
      )}
    </span>
  )
}

/** 边角的小问号：常驻的操作教学收在这里，悬停或点击展开 */
export function HelpMark({ children, label = "操作提示", attention = false }: { children: ReactNode; label?: string; attention?: boolean }) {
  const id = useId()
  const [hover, setHover] = useState<HTMLElement | null>(null)
  const [pinned, setPinned] = useState<HTMLElement | null>(null)
  const anchor = hover ?? pinned
  return (
    <span className="battle-help">
      <button
        type="button"
        className="battle-help__btn"
        data-attention={attention ? "true" : undefined}
        aria-label={label}
        aria-expanded={Boolean(anchor)}
        aria-describedby={anchor ? id : undefined}
        onMouseEnter={event => setHover(event.currentTarget)}
        onMouseLeave={() => setHover(null)}
        onClick={event => {
          const el = event.currentTarget
          setPinned(cur => (cur ? null : el))
        }}
        onBlur={() => setPinned(null)}
      >
        ?
      </button>
      {anchor && (
        <ReadoutTip id={id} anchor={anchor}>
          {children}
        </ReadoutTip>
      )}
    </span>
  )
}
