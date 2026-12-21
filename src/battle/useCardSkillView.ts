import { useCallback, useEffect, useState } from "react"

import type { BattleState } from "@choke/shared/battle/types"

/** panel：点卡牌原位展开技能面板；split：卡槽上下分栏，技能直接点 */
export type CardSkillView = "panel" | "split"

const STORAGE_KEY = "choke:battle-card-skill-view"

function readView(): CardSkillView {
  try {
    return localStorage.getItem(STORAGE_KEY) === "split" ? "split" : "panel"
  } catch {
    return "panel"
  }
}

/**
 * 战斗卡槽的技能交互模式，记在本机，默认「卡面展开」。
 * 同一时间最多展开一张卡；点卡外空白、右上角关闭或按 Esc 收起。
 * 卡已行动、DOWN，或不在我方回合 / 换人抽屉打开时，展开态自动作废。
 */
export function useCardSkillView(battle: BattleState | null, suspended: boolean) {
  const [view, setView] = useState<CardSkillView>(readView)
  const [openUid, setOpenUid] = useState<number | null>(null)

  const activeUid = battle && battle.phase === "player" && !suspended
    ? battle.cards.find(card => card.uid === openUid && !card.acted && !card.down)?.uid ?? null
    : null

  // 展开态作废（已行动、换回合、开换人抽屉）时在渲染期同步清掉，免得下一回合又自己弹开
  if (openUid !== null && activeUid === null) setOpenUid(null)

  useEffect(() => {
    if (activeUid === null) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return
      event.preventDefault()
      event.stopPropagation()
      setOpenUid(null)
    }
    const onDown = (event: PointerEvent) => {
      const target = event.target
      if (target instanceof Element && target.closest("[data-bcs-open='true']")) return
      setOpenUid(null)
    }
    window.addEventListener("keydown", onKey, true)
    window.addEventListener("pointerdown", onDown, true)
    return () => {
      window.removeEventListener("keydown", onKey, true)
      window.removeEventListener("pointerdown", onDown, true)
    }
  }, [activeUid])

  const toggle = useCallback(() => {
    setOpenUid(null)
    setView(current => {
      const next: CardSkillView = current === "panel" ? "split" : "panel"
      try {
        localStorage.setItem(STORAGE_KEY, next)
      } catch {
        /* 存不了就只在本次生效 */
      }
      return next
    })
  }, [])
  const open = useCallback((uid: number) => setOpenUid(uid), [])
  const close = useCallback(() => setOpenUid(null), [])

  return {
    view,
    openUid: activeUid,
    open,
    close,
    toggle,
    label: view === "panel" ? "分栏模式" : "卡面模式",
    hint: view === "panel"
      ? "当前：卡面展开（点卡牌展开完整技能面板）。点击切换为上下分栏：技能直接在卡面上下两侧点击释放。"
      : "当前：上下分栏（卡面上下两侧直接点技能释放）。点击切换回卡面展开：点卡牌展开完整技能面板。",
  }
}
