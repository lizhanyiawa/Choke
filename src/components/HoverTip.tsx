import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react"
import { createPortal } from "react-dom"

import "./hover-tip.css"

const EDGE = 8
const GAP = 6

export interface HoverTipProps {
  /** 浮层内容；为空时不出现 */
  tip: ReactNode
  children: ReactNode
  /** 浮层出现在触发器上方或下方；空间不够时自动翻到另一侧 */
  side?: "top" | "bottom"
  /** 浮层与触发器的水平对齐方式；超出视口时自动夹回屏幕内 */
  align?: "start" | "center" | "end"
  /** 触发器占满整行（放进网格或纵向 flex 时用） */
  block?: boolean
  className?: string
}

/**
 * 项目统一的悬浮说明：暗色磨砂浮层，深浅主题下外观一致，替代浏览器原生 title。
 * 浮层挂在 body 上用 fixed 定位，不会被滚动容器或 overflow: hidden 裁掉。
 * 悬停和键盘聚焦都会出现；被禁用的按钮也能触发（样式里让禁用按钮不吞指针事件）。
 */
export function HoverTip({
  tip,
  children,
  side = "top",
  align = "center",
  block = false,
  className = "",
}: HoverTipProps) {
  const id = useId()
  const triggerRef = useRef<HTMLSpanElement>(null)
  const bubbleRef = useRef<HTMLSpanElement>(null)
  const [open, setOpen] = useState(false)
  const hasTip = tip !== null && tip !== undefined && tip !== false && tip !== ""
  const shown = open && hasTip

  useLayoutEffect(() => {
    const trigger = triggerRef.current
    const bubble = bubbleRef.current
    if (!shown || !trigger || !bubble) return
    const rect = trigger.getBoundingClientRect()
    const width = bubble.offsetWidth
    const height = bubble.offsetHeight

    let left =
      align === "start" ? rect.left : align === "end" ? rect.right - width : rect.left + rect.width / 2 - width / 2
    left = Math.max(EDGE, Math.min(left, window.innerWidth - width - EDGE))

    const above = rect.top - height - GAP
    const below = rect.bottom + GAP
    let top = side === "top" ? above : below
    if (side === "top" && top < EDGE) top = below
    else if (side === "bottom" && below + height > window.innerHeight - EDGE) top = above

    bubble.style.left = `${left}px`
    bubble.style.top = `${Math.max(EDGE, top)}px`
    bubble.style.visibility = "visible"
  }, [shown, align, side, tip])

  // 页面滚动或窗口变化后位置会失准，直接收起
  useEffect(() => {
    if (!shown) return
    const close = () => setOpen(false)
    window.addEventListener("scroll", close, true)
    window.addEventListener("resize", close)
    return () => {
      window.removeEventListener("scroll", close, true)
      window.removeEventListener("resize", close)
    }
  }, [shown])

  return (
    <span
      ref={triggerRef}
      className={`hover-tip${block ? " is-block" : ""}${className ? ` ${className}` : ""}`}
      aria-describedby={shown ? id : undefined}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onFocus={() => setOpen(true)}
      onBlur={() => setOpen(false)}
    >
      {children}
      {shown &&
        createPortal(
          <span ref={bubbleRef} id={id} role="tooltip" className="hover-tip__bubble">
            {tip}
          </span>,
          document.body,
        )}
    </span>
  )
}
