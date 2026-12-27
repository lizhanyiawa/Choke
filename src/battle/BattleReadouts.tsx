import { useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { createPortal } from "react-dom"
import {
  GiBrokenShield,
  GiCrackedShield,
  GiDrop,
  GiFlame,
  GiHornedSkull,
  GiIceBolt,
  GiLightningBow,
  GiShield,
  GiSleepy,
  GiThornyVine,
} from "react-icons/gi"
import { LuChevronDown, LuTriangleAlert } from "react-icons/lu"
import type { SideSupportUnit, StatusEffect } from "@choke/shared/battle/types"
import { ELEMENT_LABEL } from "@/card/data"
import { estimateDotDamage, formatShortDamage, type DotPreviewTarget, type EnemyThreatEstimate } from "./forecast"
import type { SkillPreview } from "./useSkillRows"
import "./battle-readouts.css"

/** 状态详情字典：为敌我双方及单卡状态返回清晰中文效果说明（含层数、百分比与剩余回合） */
export function describeStatus(status: StatusEffect): string {
  const stacks = status.stacks ?? 1
  const pct = Math.round(Math.abs(status.amount ?? 0) * 100)
  const turns = status.turns > 0 ? `剩余 ${status.turns} 回合` : "本回合有效"

  switch (status.id) {
    case "burn":
      return `每回合损失 3% 最大生命；敌方带燃烧时受火属性伤害 +20% · ${turns}`
    case "poison":
      return `每回合损失 3% 当前生命（我方按最大生命 3% 计） · ${turns}`
    case "bleed":
      return `已叠加 ${stacks} 层，每回合损失 ${stacks}% 最大生命（我方 3%×层数） · ${turns}`
    case "freeze":
      return `敌方受冰属性伤害 +20%；我方全队主动技能 +1 AP 且无法抢攻 · ${turns}`
    case "shock":
      return `敌方受雷属性伤害 +30% · ${turns}`
    case "vulnerable":
      return `受到全部直接伤害 +30% · ${turns}`
    case "armor_break":
      return `已破防 ${stacks} 层：削减防御/装甲支援档位；敌方无装甲时降低抗性 · ${turns}`
    case "enrage":
      return `攻击力 +40%，物理防御 −30% · ${turns}`
    case "vigilant":
      return `免疫眠咒与击晕等硬控效果 · ${turns}`
    case "silence":
      return `处于沉默状态，法师与辅助无法使用主动技能 · ${turns}`
    case "stun":
      return `处于眩晕状态，本回合无法行动且无法抢攻 · ${turns}`
    case "sleep":
      return `处于睡眠状态，行动被封印（受击即醒） · ${turns}`
    case "confuse":
      return `混乱中，造成伤害降低 25%（×0.75） · ${turns}`
    case "slow":
      return `迟缓中，无法触发迅捷抢攻 · ${turns}`
    case "thorns":
      return `受击时反击敌方 45% 智力对应的木属性魔法伤害（每行动至多 3 次） · ${turns}`
    case "weaken":
      return `攻击与智力输出降低 20% · ${turns}`
    case "fear":
      return `每回合 AP 恢复 −1 · ${turns}`
    case "heal_block":
      return `受到的治疗效果减半（×0.5）；敌方无法回复生命 · ${turns}`
    case "charm":
      return `行动时有 50% 概率攻击失误并自伤 · ${turns}`
    case "support_ban":
      return `侧面支援被封印 · ${turns}`
    case "buff_atk":
      return `全队攻击力 +${pct || 20}%（同区正面增益取最高） · ${turns}`
    case "buff_int":
      return `全队智力 +${pct || 20}%（同区正面增益取最高） · ${turns}`
    case "buff_def":
      return `全队防御力 +${pct || 20}%（同区正面增益取最高） · ${turns}`
    default: {
      if (status.stat) {
        const statLabel = status.stat === "atk" ? "攻击" : status.stat === "int" ? "智力" : "防御"
        const sign = status.amount >= 0 ? "+" : "−"
        return `${statLabel} ${sign}${pct}% · ${turns}`
      }
      return `${status.name}${stacks > 1 ? ` ×${stacks}` : ""} · ${turns}`
    }
  }
}

function statusIcon(id: string) {
  switch (id) {
    case "armor_break":
      return <GiCrackedShield />
    case "burn":
    case "enrage":
      return <GiFlame />
    case "poison":
    case "bleed":
      return <GiDrop />
    case "freeze":
    case "slow":
      return <GiIceBolt />
    case "shock":
      return <GiLightningBow />
    case "thorns":
      return <GiThornyVine />
    case "stun":
    case "sleep":
      return <GiSleepy />
    case "vulnerable":
      return <GiBrokenShield />
    case "vigilant":
    case "buff_def":
      return <GiShield />
    case "silence":
    case "confuse":
    case "fear":
    case "weaken":
    case "heal_block":
    case "charm":
      return <GiHornedSkull />
    default:
      return null
  }
}

export function StatusPill({
  status,
  bad = false,
  compact = false,
  dotTarget,
}: {
  status: StatusEffect
  bad?: boolean
  compact?: boolean
  dotTarget?: DotPreviewTarget
}) {
  const id = useId()
  const [hover, setHover] = useState<{ anchor: HTMLElement; pointer: { x: number; y: number } } | null>(null)
  const [focus, setFocus] = useState<HTMLElement | null>(null)
  const anchor = hover?.anchor ?? focus
  const icon = statusIcon(status.id)
  const detail = describeStatus(status)
  const stacksText = status.stacks && status.stacks > 1 ? `×${status.stacks}` : ""
  const dot = dotTarget ? estimateDotDamage(status, dotTarget) : null

  return (
    <span
      className={`choke-buff-pill ${bad ? "choke-buff-pill--bad" : ""} ${compact ? "choke-buff-pill--compact" : ""}`}
      tabIndex={0}
      aria-describedby={anchor ? id : undefined}
      onMouseEnter={(event) => setHover({ anchor: event.currentTarget, pointer: { x: event.clientX, y: event.clientY } })}
      onMouseLeave={() => setHover(null)}
      onFocus={(event) => setFocus(event.currentTarget)}
      onBlur={() => setFocus(null)}
    >
      {icon}
      {!compact && status.name}
      {stacksText}
      {dot && !compact && <em className="choke-dot-hint">-{formatShortDamage(dot.amount)}</em>}
      <i>{status.turns}</i>
      {anchor && (
        <ReadoutTip id={id} anchor={anchor} pointer={hover?.pointer}>
          <b>
            {status.name}
            {stacksText}
          </b>
          <span>{detail}</span>
          {dot && (
            <div className="battle-readout-effect battle-readout-effect--dot">
              <b>回合末预计伤害：~{dot.amount.toLocaleString("en-US")}</b>
              <small>{dot.orderHint}</small>
            </div>
          )}
        </ReadoutTip>
      )}
    </span>
  )
}

interface LogGroup {
  key: string
  title: string
  items: string[]
}

const ROUND_HEADER_RE = /^——\s*Round\s+(\d+)\s+开始/

function groupLogLines(lines: string[]): LogGroup[] {
  const chronological = lines.slice().reverse()
  const groups: LogGroup[] = []
  let current: LogGroup = { key: "prep", title: "开战准备", items: [] }

  for (const line of chronological) {
    const match = line.match(ROUND_HEADER_RE)
    if (match) {
      if (current.items.length > 0 || groups.length > 0) {
        groups.push(current)
      }
      current = { key: `round-${match[1]}`, title: `Round ${match[1]}`, items: [line] }
    } else {
      current.items.push(line)
    }
  }
  if (current.items.length > 0 || groups.length === 0) {
    groups.push(current)
  }
  return groups
}

function logLineTone(line: string): "gold" | "good" | "bad" | undefined {
  if (/暴击|必杀|BOOST|二连发动|追击/.test(line)) return "gold"
  if (/击破|打断成功|恢复|救醒|讨伐成功|净化|扛住了/.test(line)) return "good"
  if (/承受|DOWN|击倒|打醒|抵抗|失败|陷入|全灭|生命归零|拆毁/.test(line)) return "bad"
  return undefined
}

export function BattleLog({ lines }: { lines: string[] }) {
  const list = useRef<HTMLDivElement>(null)
  const follow = useRef(true)
  const groups = useMemo(() => groupLogLines(lines), [lines])
  const [toggled, setToggled] = useState<Record<string, boolean>>({})

  useLayoutEffect(() => {
    if (follow.current && list.current) list.current.scrollTop = list.current.scrollHeight
  }, [lines])

  return (
    <section className="battle-readout-log" aria-label="战报">
      <h3>战报</h3>
      <div
        ref={list}
        className="battle-log-lines"
        tabIndex={0}
        aria-label="战报记录"
        onScroll={(event) => {
          const el = event.currentTarget
          follow.current = el.scrollHeight - el.clientHeight - el.scrollTop < 3
        }}
      >
        {groups.map((group, idx) => {
          const defaultOpen = idx >= groups.length - 2
          const open = toggled[group.key] ?? defaultOpen
          return (
            <div className="battle-log-group" key={group.key} data-open={open ? "true" : "false"}>
              <button
                type="button"
                className="battle-log-group__head"
                aria-expanded={open}
                onClick={() => setToggled((prev) => ({ ...prev, [group.key]: !open }))}
              >
                <LuChevronDown className="battle-log-group__chev" aria-hidden />
                <span>{group.title}</span>
                <small>{group.items.length} 条</small>
              </button>
              <div className="battle-log-group__body">
                <div className="battle-log-group__inner">
                  {group.items.map((line, i) => (
                    <p key={`${group.key}-${i}`} data-tone={logLineTone(line)}>
                      {line}
                    </p>
                  ))}
                </div>
              </div>
            </div>
          )
        })}
      </div>
    </section>
  )
}

export function ReadoutTip({ anchor, pointer, children, id }: {
  anchor: HTMLElement; pointer?: SkillPreview["pointer"]; children: ReactNode; id?: string
}) {
  const tip = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = tip.current!
    const bound = (n: number, max: number) => Math.max(6, Math.min(n, max - 6))
    let x = pointer?.x, y = pointer?.y
    const place = () => {
      const source = anchor.getBoundingClientRect()
      const px = x ?? source.right, py = y ?? source.top
      const w = el.offsetWidth, h = el.offsetHeight
      const left = px + 12 + w <= innerWidth - 6 ? px + 12 : (x ?? source.left) - w - 12
      el.style.left = `${bound(left, innerWidth - w)}px`
      const top = py - h - 10 >= 6 ? py - h - 10 : (y ?? source.bottom) + 10
      el.style.top = `${bound(top, innerHeight - h)}px`
    }
    place()
    // Only the open tooltip tracks the mouse. Combat state and card faces stay untouched.
    const move = (event: MouseEvent) => {
      x = event.clientX
      y = event.clientY
      place()
    }
    if (pointer) anchor.addEventListener("mousemove", move)
    const observer = new ResizeObserver(place)
    observer.observe(anchor)
    observer.observe(el)
    window.addEventListener("scroll", place, true)
    window.addEventListener("resize", place)
    return () => {
      if (pointer) anchor.removeEventListener("mousemove", move)
      observer.disconnect()
      window.removeEventListener("scroll", place, true)
      window.removeEventListener("resize", place)
    }
  }, [anchor, pointer])
  // 远征战斗有独立的全屏层；提示放在战斗视口内，避免挂到 body 后被全屏层盖住。
  const viewport = anchor.closest(".choke-viewport") ?? anchor.ownerDocument.body
  return createPortal(<div className="battle-readout-tip" role="tooltip" id={id} ref={tip}>{children}</div>, viewport)
}

export function SkillHint({ hint }: { hint: SkillPreview | null }) {
  if (!hint || hint.inline) return null
  return <ReadoutTip key={hint.text} anchor={hint.anchor} pointer={hint.pointer}>
    <b>{hint.heading}</b>{hint.reason && <strong>{hint.reason}</strong>}
    <span>{hint.description}</span>
    {hint.multiplier && <div className="battle-readout-effect"><b>敌方克制：</b>{hint.multiplier}</div>}
    {hint.effects.map(effect => <div className="battle-readout-effect" key={effect.name}>
      <b>【{effect.name}】：</b>{effect.description}
    </div>)}
  </ReadoutTip>
}

export const TRIGGER_READOUTS = {
  boost: { title: "BOOST", description: "这张卡本回合首次使用的主动技能伤害 ×1.5。" },
  critical_art: { title: "必杀 3.0×", description: "这张卡本回合首次使用的主动技能伤害 ×3.0。" },
  double_cast: { title: "连击 ×2", description: "这张卡本回合首次使用的主动技能发动两次。" },
} as const

export function TriggerReadout({ trigger, label }: { trigger: keyof typeof TRIGGER_READOUTS; label: string }) {
  const id = useId()
  const [hover, setHover] = useState<{ anchor: HTMLElement; pointer: { x: number; y: number } } | null>(null)
  const [focus, setFocus] = useState<HTMLElement | null>(null)
  const anchor = hover?.anchor ?? focus
  const readout = TRIGGER_READOUTS[trigger]
  return <div className="choke-center-trigger" data-trigger={trigger}>
    <span tabIndex={0} aria-describedby={anchor ? id : undefined}
      onMouseEnter={event => setHover({ anchor: event.currentTarget, pointer: { x: event.clientX, y: event.clientY } })}
      onMouseLeave={() => setHover(null)} onFocus={event => setFocus(event.currentTarget)} onBlur={() => setFocus(null)}>
      {label}
    </span>
    {anchor && <ReadoutTip id={id} anchor={anchor} pointer={hover?.pointer}>
      <b>{readout.title}</b><span>{readout.description}</span>
    </ReadoutTip>}
  </div>
}


const SUPPORT_KIND_LABEL: Record<SideSupportUnit["kind"], string> = {
  attack: "攻击支援",
  defense: "防御支援",
  armor: "装甲支援",
  aura: "光环支援",
  thorns: "荆棘支援",
  charge: "蓄力支援",
  shell: "硬壳支援",
  barrier: "次数屏障",
  regen: "再生支援",
  ward: "减伤结界",
  suppression: "压制干扰",
  strategist: "军师光环",
  poison_boost: "毒伤强化",
  assemble: "组装支援",
  stacking: "叠层支援",
}

function defaultSupportRoleText(unit: SideSupportUnit): string {
  switch (unit.kind) {
    case "barrier": {
      const stacks = unit.stacks ?? 0
      return `抵消 ${stacks} 次直接命中（不挡持续伤害）`
    }
    case "regen":
      return `敌方回合末回复 ${Math.round((unit.healPct ?? 0.05) * 100)}% 最大生命`
    case "ward": {
      const kindLabel = unit.wardKind === "magic" ? "法术" : "物理"
      return `受到的${kindLabel}直接伤害 −${Math.round((unit.pct ?? 0.5) * 100)}%`
    }
    case "suppression": {
      const parts: string[] = []
      if (unit.apPenalty) parts.push(`AP 回复 −${Math.min(1, unit.apPenalty)}`)
      if (unit.healPenalty) parts.push(`我方治疗 −${Math.round(unit.healPenalty * 100)}%`)
      if (unit.supportProcPenalty) parts.push(`支援触发 −${Math.round(unit.supportProcPenalty * 100)}%`)
      return parts.join(" · ") || "施加战场压制效果"
    }
    case "aura": {
      const statLabel = unit.stat === "def" ? "防御" : unit.stat === "int" ? "智力" : "攻击"
      return `${statLabel} +${Math.round((unit.amount ?? unit.pct ?? 0) * 100)}%`
    }
    case "defense":
      return `防御 ${unit.defenseTier ?? 1} 档减伤`
    default:
      return unit.roleText
  }
}

export function SupportReadout({ unit, side, icon, description }: { unit: SideSupportUnit; side: "enemy" | "party"; icon: ReactNode; description?: string }) {
  const id = useId()
  const [hover, setHover] = useState<{ anchor: HTMLElement; pointer: { x: number; y: number } } | null>(null)
  const [focus, setFocus] = useState<HTMLElement | null>(null)
  const anchor = hover?.anchor ?? focus
  const stacksText =
    unit.kind === "barrier" && unit.stacks != null
      ? `屏障 ${unit.stacks}${unit.maxStacks ? `/${unit.maxStacks}` : ""} 层`
      : unit.kind === "charge" && unit.stacks != null
        ? `蓄力 ${unit.stacks}/${unit.maxStacks ?? 3}`
        : null
  const life = unit.permanent ? "永久" : unit.turns !== undefined ? `剩余 ${unit.turns} 回合` : null
  const tier = unit.tier ?? 1
  const strength = unit.kind === "shell" ? "不可拆除" : `强度 ${tier}`
  const kindLabel = SUPPORT_KIND_LABEL[unit.kind]
  const resolvedDesc = description || unit.roleText || defaultSupportRoleText(unit)
  return <div className="battle-support" data-side={side} data-active={unit.triggered || undefined} tabIndex={0}
    aria-describedby={anchor ? id : undefined}
    onMouseEnter={event => setHover({ anchor: event.currentTarget, pointer: { x: event.clientX, y: event.clientY } })}
    onMouseLeave={() => setHover(null)}
    onFocus={event => setFocus(event.currentTarget)} onBlur={() => setFocus(null)}>
    <span className="battle-support-icon" aria-hidden>{icon}</span>
    <div className="battle-support-copy"><b>{unit.name} <em>{strength}</em></b><small>{[life, stacksText ?? resolvedDesc].filter(Boolean).join(" · ")}</small></div>
    {anchor && <ReadoutTip id={id} anchor={anchor} pointer={hover?.pointer}>
      <b>{unit.name} · {kindLabel} · {ELEMENT_LABEL[unit.element]}{stacksText && ` · ${stacksText}`}{life && ` · ${life}`}</b><span>{resolvedDesc}</span>
      <small>{unit.kind === "shell" ? "无法拆除" : `支援强度 ${tier} · 需要强度 ${tier} 或以上的拆除技能`}</small>
    </ReadoutTip>}
  </div>
}

export function LethalRiskBadge({ threat }: { threat: EnemyThreatEstimate }) {
  const id = useId()
  const [hover, setHover] = useState<{ anchor: HTMLElement; pointer: { x: number; y: number } } | null>(null)
  const [focus, setFocus] = useState<HTMLElement | null>(null)
  const anchor = hover?.anchor ?? focus
  if (threat.level === "none") return null

  const label = threat.level === "lethal" ? "致命风险" : "高危预警"
  const pct = Math.min(999, Math.round(threat.ratio * 100))
  const defParts: string[] = []
  if (threat.manualTier > 0) defParts.push(`手动防御 ${threat.manualTier} 档`)
  if (threat.armorTier > 0) defParts.push(`侧面装甲 ${threat.armorTier} 档`)
  if (threat.reductionPct > 0) defParts.push(`合计减伤约 ${threat.reductionPct}%`)
  const defText = defParts.length > 0 ? defParts.join(" · ") : "当前无防御减伤"

  return (
    <span
      className="choke-lethal-badge"
      data-level={threat.level}
      tabIndex={0}
      role="status"
      aria-describedby={anchor ? id : undefined}
      onMouseEnter={(event) => setHover({ anchor: event.currentTarget, pointer: { x: event.clientX, y: event.clientY } })}
      onMouseLeave={() => setHover(null)}
      onFocus={(event) => setFocus(event.currentTarget)}
      onBlur={() => setFocus(null)}
    >
      <LuTriangleAlert aria-hidden />
      <b>{label}</b>
      {anchor && (
        <ReadoutTip id={id} anchor={anchor} pointer={hover?.pointer}>
          <b>{threat.level === "lethal" ? "致命风险：下回合可能团灭" : `高危预警：预计受击约占当前生命 ${pct}%`}</b>
          <span>
            预计总伤害：~{threat.low.toLocaleString("en-US")} – {threat.high.toLocaleString("en-US")}（当前 HP：{threat.partyHp.toLocaleString("en-US")}）
          </span>
          <small>{defText}</small>
          <div className="battle-readout-effect battle-readout-effect--dot">
            <b>建议：</b>抬高防御档位、使用治疗/嘲讽，或先打断高威胁意图。
          </div>
        </ReadoutTip>
      )}
    </span>
  )
}
