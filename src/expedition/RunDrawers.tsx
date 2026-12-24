import { useEffect, useRef, useState, type ReactNode } from "react"
import { GameCardFace } from "@/card/GameCardFace"
import { RewardChips } from "@/flat/ui/Rewards"
import { useT } from "@/i18n/messages"
import type { MailAttachmentLine } from "@choke/shared/mail"
import type { CardFaceData } from "@choke/shared/types"

export type DrawerId = "squad" | "loot" | "objectives"

/** 底部升起（队伍）或右侧滑出（战利品 / 目标）的抽屉；Esc、点遮罩关闭 */
export function Drawer({
  side,
  title,
  meta,
  headerRight,
  onClose,
  children,
}: {
  side: "bottom" | "right"
  title: string
  meta?: ReactNode
  headerRight?: ReactNode
  onClose: () => void
  children: ReactNode
}) {
  const t = useT()
  const panelRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    panelRef.current?.focus({ preventScroll: true })
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose()
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [onClose])
  return (
    <div className="xp-drawer" data-side={side}>
      <div className="xp-drawer__scrim" onClick={onClose} aria-hidden />
      <div className="xp-drawer__panel" role="dialog" aria-label={title} tabIndex={-1} ref={panelRef}>
        <header className="xp-drawer__head">
          <div className="xp-drawer__head-left">
            <h2>{title}</h2>
            {meta && <div className="xp-drawer__meta">{meta}</div>}
          </div>
          <div className="xp-drawer__head-right">
            {headerRight}
            <button type="button" className="xp-drawer__close" aria-label={t("common.close")} onClick={onClose}>
              ×
            </button>
          </div>
        </header>
        <div className="xp-drawer__body">{children}</div>
      </div>
    </div>
  )
}

export interface SquadCard {
  userCardId: number
  face: CardFaceData
  hp: number
  bp: number
  isMain: boolean
}

/** 出征卡池：左主力阵容 ⇄ 右备选名单双栏并排，支持点击与拖拽互换及主力调序 */
export function SquadGrid({
  cards,
  maxSlots,
  totalMaxSlots = 7,
  lineupOrder,
  selectedId,
  onSelect,
  onSwapPair,
  onReorderMain,
}: {
  cards: SquadCard[]
  maxSlots: number
  totalMaxSlots?: number
  lineupOrder?: number[]
  selectedId?: number | null
  onSelect?: (card: SquadCard) => void
  onSwapPair?: (mainId: number, benchId: number) => void
  onReorderMain?: (fromId: number, toId: number) => void
}) {
  const t = useT()
  const [dragged, setDragged] = useState<{ id: number; isMain: boolean } | null>(null)
  const [dropTargetId, setDropTargetId] = useState<number | null>(null)
  const interactive = Boolean(onSelect || onSwapPair || onReorderMain)

  const orderIndex = new Map((lineupOrder ?? []).map((id, i) => [id, i]))
  const mainCards = cards
    .filter((c) => c.isMain)
    .sort((a, b) => (orderIndex.get(a.userCardId) ?? 999) - (orderIndex.get(b.userCardId) ?? 999))
  const benchCards = cards.filter((c) => !c.isMain)
  const selectedCard = selectedId != null ? cards.find((c) => c.userCardId === selectedId) : undefined

  const renderCard = (card: SquadCard, index: number, slotOrder?: number) => {
    const { userCardId, face, hp, isMain } = card
    const canSwap = Boolean(onSwapPair && dragged && dragged.isMain !== isMain)
    const canReorder = Boolean(onReorderMain && dragged && dragged.isMain && isMain && dragged.id !== userCardId)
    const canDrop = canSwap || canReorder
    const canDrag = Boolean((isMain && (onSwapPair || onReorderMain)) || (!isMain && onSwapPair))

    return (
      <article
        className="xp-squad-card"
        key={userCardId}
        data-main={isMain || undefined}
        data-interactive={interactive ? "true" : undefined}
        data-selected={selectedId === userCardId ? "true" : undefined}
        data-drop-target={canDrop && dropTargetId === userCardId ? "true" : undefined}
        role={interactive ? "button" : undefined}
        tabIndex={interactive ? 0 : undefined}
        draggable={canDrag}
        style={{ animationDelay: `${index * 28}ms` }}
        onClick={onSelect ? () => onSelect(card) : undefined}
        onDragStart={
          canDrag
            ? (e) => {
                e.dataTransfer.effectAllowed = "move"
                e.dataTransfer.setData("text/plain", String(userCardId))
                setDragged({ id: userCardId, isMain })
              }
            : undefined
        }
        onDragEnd={
          canDrag
            ? () => {
                setDragged(null)
                setDropTargetId(null)
              }
            : undefined
        }
        onDragOver={
          canDrop
            ? (e) => {
                e.preventDefault()
                e.dataTransfer.dropEffect = "move"
                if (dropTargetId !== userCardId) setDropTargetId(userCardId)
              }
            : undefined
        }
        onDragLeave={
          canDrop
            ? () => {
                if (dropTargetId === userCardId) setDropTargetId(null)
              }
            : undefined
        }
        onDrop={
          canDrop && dragged
            ? (e) => {
                e.preventDefault()
                const draggedCard = dragged
                setDragged(null)
                setDropTargetId(null)
                if (draggedCard.isMain && isMain) {
                  onReorderMain?.(draggedCard.id, userCardId)
                } else {
                  const mainId = draggedCard.isMain ? draggedCard.id : userCardId
                  const benchId = draggedCard.isMain ? userCardId : draggedCard.id
                  onSwapPair?.(mainId, benchId)
                }
              }
            : undefined
        }
        onKeyDown={
          onSelect
            ? (e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault()
                  onSelect(card)
                }
              }
            : undefined
        }
      >
        {slotOrder !== undefined && (
          <span className="xp-squad-slot-badge bk-num" aria-label={`出战位 #${slotOrder}`}>
            #{slotOrder}
          </span>
        )}
        <div className="xp-squad-card__art">
          <GameCardFace card={face} eager />
        </div>
        <div className="xp-squad-card__nums bk-num">
          <span className="xp-squad-card__hp">HP +{hp.toLocaleString("en-US")}</span>
        </div>
      </article>
    )
  }

  const slotCount = Math.max(totalMaxSlots, maxSlots, mainCards.length)

  return (
    <div className="xp-squad-wrap" data-no-light>
      {selectedCard && interactive && (
        <div className="xp-squad-guidance" role="status">
          <span>
            已选中 <b>【{selectedCard.face.name}】</b>，点击目标槽位即可
            {selectedCard.isMain ? "调换出战顺序或与右侧备选互换" : "替换左侧主力上场"}（再次点击取消）
          </span>
        </div>
      )}
      <div className="xp-squad-sections">
        <section className="xp-squad-zone" data-zone="main">
          <header className="xp-squad-zone__head">
            <b>{t("drawer.main")}</b>
            <span className="bk-num">
              {mainCards.length} / {maxSlots} 槽位
            </span>
            <em>左栏上阵 · 支持拖拽或点击调序</em>
          </header>
          <div className="xp-squad-grid xp-squad-grid--main">
            {Array.from({ length: slotCount }, (_, idx) => {
              const slotNum = idx + 1
              const card = mainCards[idx]
              if (card) return renderCard(card, idx, slotNum)
              const locked = slotNum > maxSlots
              return (
                <div
                  key={`slot-${slotNum}`}
                  className="xp-squad-empty-slot"
                  data-locked={locked ? "true" : undefined}
                >
                  <span className="xp-squad-slot-badge bk-num">#{slotNum}</span>
                  <b>{locked ? "未解锁" : "空槽位"}</b>
                  <small>{locked ? "远征升级解锁" : "可从右侧补位"}</small>
                </div>
              )
            })}
          </div>
        </section>

        <section className="xp-squad-zone" data-zone="bench">
          <header className="xp-squad-zone__head">
            <b>{t("drawer.bench")}</b>
            <span className="bk-num">{benchCards.length} 张</span>
            <em>{benchCards.length > 0 ? "点击或拖拽到左侧主力槽位互换" : "暂无替补成员"}</em>
          </header>
          {benchCards.length > 0 ? (
            <div className="xp-squad-grid xp-squad-grid--bench">
              {benchCards.map((c, i) => renderCard(c, mainCards.length + i))}
            </div>
          ) : (
            <div className="xp-squad-bench-empty">当前出征卡池成员已全部编入主力阵容。</div>
          )}
        </section>
      </div>
    </div>
  )
}

export function LootList({ lines }: { lines: MailAttachmentLine[] }) {
  const t = useT()
  return (
    <>
      <p className="bk-note">{t("drawer.lootNote")}</p>
      {lines.length > 0 ? (
        <RewardChips lines={lines} className="xp-run__reward-chips" />
      ) : (
        <p className="xp-drawer__empty">{t("drawer.lootEmpty")}</p>
      )}
    </>
  )
}

export function ObjectiveList({ items }: { items: { text: string; met: boolean }[] }) {
  const t = useT()
  if (items.length === 0) return <p className="xp-drawer__empty">{t("drawer.objNone")}</p>
  return (
    <ul className="xp-obj-list">
      {items.map((item, index) => (
        <li key={index} data-met={item.met}>
          <span className="xp-obj-list__badge">{item.met ? t("drawer.objMet") : t("drawer.objPending")}</span>
          <p>{item.text}</p>
        </li>
      ))}
    </ul>
  )
}
