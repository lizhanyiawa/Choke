import { describeSkill, describeSkillEffects } from "@choke/shared/skill-check"
import type { SkillDef, SkillEffect } from "@choke/shared/skills"
import { useCallback, useMemo, useState } from "react"
import type { MouseEvent, KeyboardEvent } from "react"
import { ELEMENT_LABEL } from "@/card/data"
import { canUseSkillReason, effectiveApCost } from "@choke/shared/battle/engine"
import { elementMultiplier } from "@choke/shared/battle/rules"
import type { BattleState } from "@choke/shared/battle/types"
import type { Element } from "@choke/shared/types"
import { playSfx } from "./sfx"

export const pointerCommand = {
  tabIndex: -1,
  onKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key === "Enter" || event.key === " ") event.preventDefault()
  },
} as const

export interface SkillPreview {
  heading: string
  description: string
  effects: SkillEffect[]
  reason: string | null
  multiplier: string | null
  text: string
  anchor: HTMLElement
  ap: number
  battle: BattleState
  pointer?: { x: number; y: number }
  /** 技能面板里已经直接印着完整描述：只预告 AP 消耗，不再弹说明框 */
  inline?: boolean
}

export type SkillState = "ready" | "passive" | "short" | "locked" | "blocked"

/** 技能面板排版用的数据；可用与否仍以引擎的 canUseSkillReason 为准 */
export interface SkillDetail {
  id: string
  name: string
  element: Element
  def: SkillDef
  state: SkillState
  ap: number
  baseAp: number
  surcharged: boolean
  reason: string | null
  /** 还要等几回合才解锁；0 表示不在锁定里 */
  lockTurns: number
  /** 还差几点 AP */
  shortBy: number
  description: string
  effects: SkillEffect[]
  multiplier: string | null
}

/**
 * 预测这个属性打当前敌人的倍率，和引擎用的是同一个 elementMultiplier。
 * 只算公开弱点和本回合露出的弱点：未发现的隐藏弱点不算，否则等于提前泄露。
 * 实际结算若命中隐藏弱点，倍率会比这里多出弱点加成。
 */
export function predictedMultiplier(battle: BattleState, element: Element): string {
  const enemy = battle.enemy
  const weak = [...enemy.weaknesses, ...enemy.exposed]
  const mult = elementMultiplier(element, enemy.element, enemy.traits, weak)
  const value = mult.toFixed(2)
  if (weak.includes(element)) return `★ ${value}x 弱点`
  if (mult > 1) return `▲ ${value}x`
  if (mult < 1) return `▼ ${value}x`
  return `· ${value}x`
}

/** Same printed rows in both layouts. The engine owns availability and AP costs. */
export function useSkillRows(battle: BattleState | null, onPlay: (index: number, id: string) => void) {
  const [hover, setHover] = useState<SkillPreview | null>(null)
  const cards = useMemo(() => battle?.cards.map((card, index) => {
    const skills = card.skills.map(skill => {
      const ap = skill.passive ? 0 : effectiveApCost(battle, card, skill)
      return { id: skill.id, name: skill.name, element: skill.element, passive: skill.passive, ap, surcharged: ap > skill.ap }
    })
    const details: SkillDetail[] = card.skills.map((skill, i) => {
      const ap = skills[i].ap
      const reason = skill.passive ? "被动 · 自动生效" : canUseSkillReason(battle, index, skill.id)
      const lockTurns = !skill.passive && skill.unlockTurn && battle.turn < skill.unlockTurn ? skill.unlockTurn - battle.turn : 0
      const shortBy = skill.passive ? 0 : Math.max(0, ap - battle.ap)
      const state: SkillState = skill.passive ? "passive"
        : !reason ? "ready"
        : lockTurns > 0 ? "locked"
        : reason.startsWith("还差") ? "short"
        : "blocked"
      return {
        id: skill.id, name: skill.name, element: skill.element, def: skill, state, ap, baseAp: skill.ap,
        surcharged: ap > skill.ap, reason, lockTurns, shortBy,
        description: describeSkill(skill),
        effects: describeSkillEffects(skill),
        multiplier: skill.passive ? null : predictedMultiplier(battle, skill.element),
      }
    })
    const build = (inline: boolean) => details.map(detail => {
      const { ap, reason } = detail
      const cost = detail.state === "passive" ? "" : ` · ${ap} AP${detail.surcharged ? `（基础 ${detail.baseAp}）` : ""}`
      const heading = `${detail.name} · ${ELEMENT_LABEL[detail.element]}${cost}`
      const { description, effects, multiplier } = detail
      const hint = { battle, ap: reason ? 0 : ap, heading, description, effects, reason, multiplier, inline, text: [heading, reason, multiplier, description, ...effects.map(effect => `${effect.name}: ${effect.description}`)].filter(Boolean).join("｜") }
      return {
        ...pointerCommand,
        type: "button" as const, "aria-disabled": Boolean(reason), "aria-label": hint.text, "data-sfx": "none",
        onMouseEnter: (event: MouseEvent<HTMLButtonElement>) => {
          setHover({ ...hint, anchor: event.currentTarget, pointer: { x: event.clientX, y: event.clientY } })
          if (!reason) playSfx("hover")
        },
        onMouseLeave: () => setHover(null),
        onClick: () => {
          if (reason) return
          setHover(null)
          playSfx("select", { rate: 1.12 })
          onPlay(index, detail.id)
        },
      }
    })
    // 卡面技能行在「卡面展开」模式里只负责亮出可用状态，点击交给卡槽去展开面板
    const faceRows = details.map(detail => ({
      ...pointerCommand,
      type: "button" as const, "aria-disabled": Boolean(detail.reason), "data-sfx": "none",
    }))
    return { face: { ...card.face, skills }, actions: build(false), panelActions: build(true), faceRows, details }
  }) ?? [], [battle, onPlay])
  const clearHint = useCallback(() => setHover(null), [])
  const hint = hover?.battle === battle ? hover : null
  return { cards, hint, clearHint }
}
