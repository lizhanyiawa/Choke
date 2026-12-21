import { useRef } from "react"
import { LuX } from "react-icons/lu"

import { HoverTip } from "@/components/HoverTip"
import { useModal } from "@/ui/useModal"

import type { LegalDocument } from "./legalDocs"

interface LegalModalProps {
  doc: LegalDocument | null
  onClose: () => void
}

/**
 * 轻量协议弹窗骨架：通透平铺 + 细线分隔，不使用圆角大框套娃。
 * 支持 Esc、点击遮罩与右上角关闭按钮退出。
 */
export function LegalModal({ doc, onClose }: LegalModalProps) {
  const panelRef = useRef<HTMLDivElement>(null)
  useModal(panelRef, { onClose, active: doc !== null })

  if (!doc) return null

  return (
    <div
      className="lg-legal-backdrop"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div
        ref={panelRef}
        className="lg-legal-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="lg-legal-title"
        tabIndex={-1}
      >
        <header className="lg-legal-head">
          <div>
            <h2 id="lg-legal-title">{doc.title}</h2>
            <p className="lg-legal-meta">最近更新：{doc.updatedAt}</p>
          </div>
          <HoverTip tip="关闭（Esc）" side="bottom" align="end">
            <button
              type="button"
              className="lg-legal-close"
              aria-label="关闭协议弹窗"
              onClick={onClose}
            >
              <LuX aria-hidden />
            </button>
          </HoverTip>
        </header>

        <div className="lg-legal-body">
          <p className="lg-legal-summary">{doc.summary}</p>
          {doc.sections.map((section) => (
            <section className="lg-legal-section" key={section.heading}>
              <h3>{section.heading}</h3>
              {section.body.map((line) => (
                <p key={line}>{line}</p>
              ))}
            </section>
          ))}
        </div>

        <footer className="lg-legal-foot">
          <button
            type="button"
            className="lg-btn-secondary lg-legal-confirm"
            onClick={onClose}
          >
            我已了解
          </button>
        </footer>
      </div>
    </div>
  )
}
