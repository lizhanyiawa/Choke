import { useId, useState, type ReactNode } from "react"
import { LuChevronDown } from "react-icons/lu"

/**
 * 原位展开 / 收起区：CSS Grid 0fr -> 1fr，缓动统一为 cubic-bezier(0.65, 0, 0.35, 1)（样式见 card-inspect.css 的 wb-collapse）。
 * 内容始终挂载，收起时用 inert 屏蔽键盘焦点和读屏。内容很重的区域（如 22 层全息）自行控制挂载时机。
 */
export function Collapse({
  open,
  id,
  className = "",
  children,
}: {
  open: boolean
  id?: string
  className?: string
  children: ReactNode
}) {
  return (
    <div
      id={id}
      className={`card-inspect__wb-collapse${open ? " is-open" : ""}${className ? ` ${className}` : ""}`}
      inert={!open}
    >
      <div className="card-inspect__wb-collapse-inner">{children}</div>
    </div>
  )
}

/** 「查看更多」折叠条：替代原生 details，展开收起走统一缓动 */
export function FoldMore({ label, children }: { label: ReactNode; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const id = useId()
  return (
    <div className="card-inspect__syn-more">
      <button
        type="button"
        className="card-inspect__syn-toggle"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((v) => !v)}
      >
        {label}
        <LuChevronDown className={`card-inspect__wb-chevron${open ? " is-up" : ""}`} aria-hidden />
      </button>
      <Collapse open={open} id={id}>
        <div className="card-inspect__syn-body">{children}</div>
      </Collapse>
    </div>
  )
}
