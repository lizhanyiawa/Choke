import { useState, type CSSProperties } from "react"
import { GiCycle } from "react-icons/gi"

import { playSfx } from "@/audio/sfx"
import { GameCardFace } from "@/card/GameCardFace"
import { JOB_LABEL } from "@/card/data"
import type { CardFaceData, Job } from "@choke/shared/types"

export interface SwapActiveSlot {
  uid: number
  name: string
  job: Job
  face: CardFaceData
  acted?: boolean
  down?: boolean
}

export interface SwapBenchSlot {
  uid: number
  job: Job
  level: number
  face: CardFaceData
  down?: boolean
}

/**
 * 战中 / 战前共用的深蓝微霓虹替补席换人面板：
 * - 顶部按实际在场人数动态等分槽位，显示缩略卡面与状态徽章（可换人 / 已行动·锁定 / DOWN·可救援）
 * - 支持点选槽位后点击替补，也支持直接把替补卡拖拽到可换主力槽位上
 */
export function BattleSwapDrawer({
  cards,
  bench,
  selectedIdx,
  onSelectIdx,
  onSwap,
  onClose,
  pointerCommand,
}: {
  cards: readonly SwapActiveSlot[]
  bench: readonly SwapBenchSlot[]
  selectedIdx: number
  onSelectIdx: (idx: number) => void
  onSwap: (slotIdx: number, benchUid: number) => void
  onClose: () => void
  pointerCommand?: Record<string, unknown>
}) {
  const [dragBenchUid, setDragBenchUid] = useState<number | null>(null)
  const [dropSlotIdx, setDropSlotIdx] = useState<number | null>(null)

  const safeIdx = Math.min(Math.max(0, selectedIdx), Math.max(0, cards.length - 1))
  const selectedCard = cards[safeIdx]
  const selectedLocked = Boolean(selectedCard?.acted && !selectedCard?.down)

  return (
    <div className="choke-swap-drawer" role="dialog" aria-label="部队替补席换人">
      <div className="choke-swap-head">
        <div>
          <b>
            <GiCycle /> 部队替补席换人
          </b>
          <span>
            点击或拖拽下方替补卡牌到槽位，即可替换 #{safeIdx + 1} 【{selectedCard?.name}
            {selectedCard?.down ? " (DOWN 救援)" : ""}】
          </span>
        </div>
        <button
          {...pointerCommand}
          type="button"
          className="choke-swap-close"
          onClick={() => {
            playSfx("close")
            onClose()
          }}
        >
          返回 ✕
        </button>
      </div>

      <div
        className="choke-swap-targets"
        style={{ "--swap-cols": Math.max(1, cards.length) } as CSSProperties}
      >
        {cards.map((c, idx) => {
          const locked = Boolean(c.acted && !c.down)
          const canDrop = dragBenchUid !== null && !locked
          const statusText = c.down ? "DOWN · 可救援" : locked ? "已行动 · 锁定" : "可换人"
          return (
            <button
              {...pointerCommand}
              key={c.uid}
              type="button"
              className="choke-swap-slot-pill"
              data-active={safeIdx === idx ? "true" : undefined}
              data-down={c.down ? "true" : undefined}
              data-locked={locked ? "true" : undefined}
              data-drop-target={canDrop && dropSlotIdx === idx ? "true" : undefined}
              onClick={() => onSelectIdx(idx)}
              onDragOver={
                canDrop
                  ? (e) => {
                      e.preventDefault()
                      e.dataTransfer.dropEffect = "move"
                      if (dropSlotIdx !== idx) setDropSlotIdx(idx)
                    }
                  : undefined
              }
              onDragLeave={
                canDrop
                  ? () => {
                      if (dropSlotIdx === idx) setDropSlotIdx(null)
                    }
                  : undefined
              }
              onDrop={
                canDrop
                  ? (e) => {
                      e.preventDefault()
                      const uid = dragBenchUid
                      setDragBenchUid(null)
                      setDropSlotIdx(null)
                      if (uid !== null) {
                        playSfx("whoosh")
                        onSwap(idx, uid)
                        onClose()
                      }
                    }
                  : undefined
              }
            >
              <div className="choke-swap-slot-thumb">
                <GameCardFace card={c.face} />
              </div>
              <div className="choke-swap-slot-copy">
                <span className="bk-num">#{idx + 1} · {JOB_LABEL[c.job]}</span>
                <b>{c.name}</b>
                <small>{statusText}</small>
              </div>
            </button>
          )
        })}
      </div>

      {selectedLocked && (
        <div className="choke-swap-warn" role="status">
          ⚠️「{selectedCard?.name}」本回合已行动，仅可替换未行动或处于 DOWN 状态的卡牌
        </div>
      )}

      <div className="choke-swap-grid">
        {bench.map((b) => (
          <button
            {...pointerCommand}
            key={b.uid}
            type="button"
            className="choke-bench-item"
            disabled={b.down || selectedLocked}
            draggable={!b.down}
            onDragStart={
              !b.down
                ? (e) => {
                    e.dataTransfer.effectAllowed = "move"
                    e.dataTransfer.setData("text/plain", String(b.uid))
                    setDragBenchUid(b.uid)
                  }
                : undefined
            }
            onDragEnd={() => {
              setDragBenchUid(null)
              setDropSlotIdx(null)
            }}
            onClick={() => {
              playSfx("whoosh")
              onSwap(safeIdx, b.uid)
              onClose()
            }}
          >
            <div className="choke-bench-card">
              <GameCardFace card={b.face} eager />
            </div>
            <span className="choke-bench-meta bk-num">
              {JOB_LABEL[b.job]} · LV{b.level}
            </span>
          </button>
        ))}
      </div>
    </div>
  )
}
