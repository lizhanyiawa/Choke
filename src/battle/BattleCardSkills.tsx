import { useState, type ButtonHTMLAttributes, type CSSProperties, type MouseEvent, type ReactNode } from "react"

import type { BattleCard } from "@choke/shared/battle/types"
import type { Rarity } from "@choke/shared/types"
import { ElementGlyph, JobGlyph } from "@/card/CardFace"
import { ELEMENT_COLOR, battlePower } from "@/card/data"
import { RichSkillText } from "@/flat/cards/skill-text"
import { useLocale } from "@/i18n/locale"
import { skillName } from "@/i18n/skills"

import { TRIGGER_READOUTS, TriggerReadout } from "./BattleReadouts"
import { Tip } from "./BattleTip"
import type { CardSkillView } from "./useCardSkillView"
import { pointerCommand, type SkillDetail } from "./useSkillRows"
import "./battle-card-skills.css"

type Action = ButtonHTMLAttributes<HTMLButtonElement>

interface Props {
  card: BattleCard
  details: readonly SkillDetail[]
  /** 悬停会弹说明框的版本：上下对半拆分按钮用 */
  actions: readonly Action[]
  /** 只预告 AP 消耗的版本：面板里已经印着完整描述，不再弹框 */
  panelActions: readonly Action[]
  view: CardSkillView
  expanded: boolean
  /** 对方回合 / 换人抽屉 / 已行动 / DOWN：只展示，点击穿透到卡槽 */
  locked: boolean
  onOpen: () => void
  onClose: () => void
}

/** 严格继承图 2 收藏卡（card-face-b2.css）的稀有度边色 */
const RARITY_BORDER: Record<Rarity, string> = {
  C: "#9395a1",
  UC: "#4fb47a",
  R: "#4f8ee0",
  E: "#9566e0",
  L: "#e2b13c",
  Mythic: "#e8475f",
  Prismatic: "#c58cff",
}

export function triggerLabel(trigger: NonNullable<BattleCard["trigger"]>) {
  return trigger === "critical_art" ? "必杀 3.0×" : trigger === "double_cast" ? "连击 ×2" : "BOOST"
}

function Art({ src, className }: { src?: string; className: string }) {
  const [broken, setBroken] = useState<string | null>(null)
  if (!src || broken === src) return null
  return (
    <img
      className={className}
      src={src}
      alt=""
      draggable={false}
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setBroken(src)}
    />
  )
}

function rarityVars(card: BattleCard): CSSProperties {
  return { "--bcs-r": RARITY_BORDER[card.face.rarity] ?? "#9395a1" } as CSSProperties
}

function skillVars(detail: SkillDetail): CSSProperties {
  return { "--el": ELEMENT_COLOR[detail.element] } as CSSProperties
}

/** 去掉 predictedMultiplier 前导的孤立符号（如 "· 1.00x" → "1.00x"），并识别语义色 */
function parseMultiplier(raw: string): { text: string; tone: "weak" | "up" | "down" | "flat" } {
  const trimmed = raw.trim()
  if (trimmed.startsWith("★")) return { text: trimmed.replace(/^★\s*/, ""), tone: "weak" }
  if (trimmed.startsWith("▲")) return { text: trimmed.replace(/^▲\s*/, ""), tone: "up" }
  if (trimmed.startsWith("▼")) return { text: trimmed.replace(/^▼\s*/, ""), tone: "down" }
  return { text: trimmed.replace(/^[·•]\s*/, ""), tone: "flat" }
}

/** 选牌态极简副标签：只给 1 个短词，不挤占安全区 */
function compactSubTag(detail: SkillDetail): string {
  if (detail.state === "passive") return "自动生效"
  if (detail.state === "short") return `还差 ${detail.shortBy} AP`
  if (detail.state === "locked") return `冷却 ${detail.lockTurns} 回合`
  if (detail.state === "blocked") return "不可释放"
  const desc = detail.description
  if (/全体|所有敌|敌方全体/.test(desc)) return "群体"
  if (/护盾|嘲讽|DEF|防御/.test(desc)) return "防御"
  if (/恢复|治疗|HP/.test(desc)) return "治疗"
  if (/攻击|伤害|斩|射|击/.test(desc)) return "攻击"
  if (/增益|提升|鼓舞|强化/.test(desc)) return "增益"
  if (/弱化|降低|衰弱|蚀/.test(desc)) return "弱化"
  return detail.surcharged ? `加价 ${detail.baseAp}→${detail.ap}` : "主动"
}

function ApChip({ detail, compact = false }: { detail: SkillDetail; compact?: boolean }) {
  if (detail.state === "passive") {
    return <span className="bcs-ap" data-state="passive">被动</span>
  }
  if (detail.state === "locked") {
    return <span className="bcs-ap" data-state="locked">{compact ? `${detail.ap} AP` : `冷却 ${detail.lockTurns}`}</span>
  }
  return (
    <span
      className="bcs-ap"
      data-state={detail.state}
      data-surcharged={detail.surcharged ? "true" : undefined}
    >
      {detail.ap} AP
    </span>
  )
}

function stateBadge(detail: SkillDetail): { text: string; tone: "warn" | "dim" } | null {
  switch (detail.state) {
    case "short":
      return { text: `AP 不足 · 还差 ${detail.shortBy}`, tone: "warn" }
    case "locked":
      return { text: `冷却 ${detail.lockTurns} 回合`, tone: "warn" }
    case "blocked":
      return detail.reason ? { text: detail.reason, tone: "dim" } : { text: "不可释放", tone: "dim" }
    case "ready":
      return detail.surcharged ? { text: `加价 · 基础 ${detail.baseAp} AP`, tone: "warn" } : null
    default:
      return null
  }
}

/** 把括号备注（如 `（最高 IV 档 -90%）`）拆出，防止 `-90%` 孤零零换行 */
function SkillDesc({ text, def }: { text: string; def: SkillDetail["def"] }) {
  const parts = text.split(/(（[^）]+）)/g).filter(Boolean)
  return (
    <span className="bcs-sk__desc-inner">
      {parts.map((part, idx) =>
        part.startsWith("（") && part.endsWith("）") ? (
          <span key={idx} className="bcs-sk__paren">{part}</span>
        ) : (
          <RichSkillText key={idx} text={part} def={def} />
        )
      )}
    </span>
  )
}

/** 技能详情态（覆盖原卡尺寸，纯深色不透明底板，绝不糊脸透图） */
function SkillPanel({
  card,
  details,
  panelActions,
  expanded,
  onClose,
}: Pick<Props, "card" | "details" | "panelActions" | "expanded" | "onClose">) {
  const locale = useLocale()
  const shown = details.slice(0, 3)
  const trigger = card.trigger && !card.acted && !card.down ? card.trigger : null

  return (
    <div
      className="bcs-panel"
      data-open={expanded ? "true" : "false"}
      data-trigger={trigger ?? undefined}
      style={rarityVars(card)}
      inert={!expanded}
      aria-hidden={!expanded}
    >
      <div className="bcs-panel__top">
        <span className="bcs-panel__avatar">
          <Art src={card.face.art} className="bcs-panel__avatar-img" />
          <span className="bcs-panel__avatar-fb" aria-hidden><JobGlyph job={card.job} /></span>
        </span>
        <span className="bcs-panel__name">{card.name}</span>
        {trigger && (
          <Tip
            text={<><b>{TRIGGER_READOUTS[trigger].title}</b> {TRIGGER_READOUTS[trigger].description}</>}
            className="bcs-panel__tip"
          >
            <span className="bcs-boost" tabIndex={0}>{triggerLabel(trigger)}</span>
          </Tip>
        )}
        <button
          {...pointerCommand}
          type="button"
          className="bcs-close"
          aria-label="关闭技能详情"
          data-sfx="close"
          onClick={onClose}
        >
          ×
        </button>
      </div>

      <div className="bcs-panel__list" data-count={shown.length}>
        {shown.map((detail, i) => {
          const badge = stateBadge(detail)
          const mult = detail.multiplier ? parseMultiplier(detail.multiplier) : null
          const isPassive = detail.state === "passive"
          const hasMeta = Boolean(badge || mult || detail.effects.length > 0 || isPassive)

          const inner: ReactNode = (
            <>
              <div className="bcs-sk__head">
                <span className="bcs-el"><ElementGlyph element={detail.element} /></span>
                <span className="bcs-sk__name">{skillName(detail.name, locale)}</span>
                <ApChip detail={detail} />
              </div>

              <div className="bcs-sk__divider" aria-hidden />

              <div className="bcs-sk__desc">
                <SkillDesc text={detail.description} def={detail.def} />
              </div>

              {hasMeta && (
                <div className="bcs-sk__meta">
                  {mult && (
                    <span className="bcs-meta-tag" data-tone={mult.tone}>
                      敌方克制 {mult.text}
                    </span>
                  )}
                  {badge && (
                    <span className="bcs-meta-tag" data-tone={badge.tone}>
                      {badge.text}
                    </span>
                  )}
                  {isPassive && !badge && !mult && detail.effects.length === 0 && (
                    <span className="bcs-meta-tag" data-tone="passive">
                      常驻被动
                    </span>
                  )}
                  {detail.effects.map(effect => (
                    <span className="bcs-effect-line" key={effect.name}>
                      <b>{effect.name}</b>
                      <span>{effect.description}</span>
                    </span>
                  ))}
                </div>
              )}
            </>
          )

          if (detail.state === "passive") {
            return (
              <div
                key={detail.id}
                className="bcs-sk"
                data-state="passive"
                style={skillVars(detail)}
              >
                {inner}
              </div>
            )
          }

          const action = panelActions[i]
          return (
            <button
              key={detail.id}
              {...action}
              type="button"
              className="bcs-sk"
              data-state={detail.state}
              style={skillVars(detail)}
              onClick={(event: MouseEvent<HTMLButtonElement>) => {
                action?.onClick?.(event)
                if (!detail.reason) onClose()
              }}
            >
              {inner}
            </button>
          )
        })}
      </div>
    </div>
  )
}

/** 3 技能卡上半区单格（半宽窄格防挤排版：第 1 行图标 + 胶囊，第 2 行技能名） */
function HalfCell({
  detail,
  action,
  onClose,
}: {
  detail: SkillDetail
  action?: Action
  onClose: () => void
}) {
  const locale = useLocale()
  const isPassive = detail.state === "passive"
  const inner = (
    <>
      <div className="bcs-cell__top">
        <span className="bcs-el bcs-el--sm"><ElementGlyph element={detail.element} /></span>
        <ApChip detail={detail} compact />
      </div>
      <div className="bcs-cell__name">{skillName(detail.name, locale)}</div>
    </>
  )

  if (isPassive) {
    return (
      <div className="bcs-half bcs-half--cell" data-state="passive" style={skillVars(detail)}>
        {inner}
      </div>
    )
  }

  return (
    <button
      {...action}
      type="button"
      className="bcs-half bcs-half--cell"
      data-state={detail.state}
      style={skillVars(detail)}
      onClick={(event: MouseEvent<HTMLButtonElement>) => {
        action?.onClick?.(event)
        if (!detail.reason) onClose()
      }}
    >
      {inner}
    </button>
  )
}

/** 上下对半拆分的单个技能热区（上半区顶部对齐，下半区底部对齐） */
function HalfZone({
  detail,
  action,
  position,
  showHelp,
  onOpen,
  onClose,
}: {
  detail?: SkillDetail
  action?: Action
  position: "top" | "bottom"
  showHelp: boolean
  onOpen: () => void
  onClose: () => void
}) {
  const locale = useLocale()

  const helpBtn = showHelp ? (
    <span
      role="button"
      tabIndex={0}
      className="bcs-help-btn"
      aria-label="查看技能详情"
      onClick={(event) => {
        event.stopPropagation()
        event.preventDefault()
        onOpen()
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.stopPropagation()
          event.preventDefault()
          onOpen()
        }
      }}
    >
      ?
    </span>
  ) : null

  if (!detail) {
    return (
      <div className={`bcs-half bcs-half--${position} bcs-half--empty`} aria-hidden>
        {helpBtn && <div className="bcs-help-corner">{helpBtn}</div>}
      </div>
    )
  }

  const isPassive = detail.state === "passive"
  const subTag = compactSubTag(detail)

  const headerRow = (
    <div className="bcs-half__row">
      <span className="bcs-el"><ElementGlyph element={detail.element} /></span>
      <span className="bcs-half__name">{skillName(detail.name, locale)}</span>
      <ApChip detail={detail} compact />
      {helpBtn}
    </div>
  )

  const subRow = (
    <div className="bcs-half__sub" data-state={detail.state}>
      {subTag}
    </div>
  )

  const body = position === "top" ? <>{headerRow}{subRow}</> : <>{subRow}{headerRow}</>

  if (isPassive) {
    return (
      <div
        className={`bcs-half bcs-half--${position}`}
        data-state="passive"
        style={skillVars(detail)}
      >
        {body}
      </div>
    )
  }

  return (
    <button
      {...action}
      type="button"
      className={`bcs-half bcs-half--${position}`}
      data-state={detail.state}
      style={skillVars(detail)}
      onClick={(event: MouseEvent<HTMLButtonElement>) => {
        action?.onClick?.(event)
        if (!detail.reason) onClose()
      }}
    >
      {body}
    </button>
  )
}

/** 战斗选牌态：严格同等固定宽高，按 skills.length 切换 2 技能上下分栏 / 3 技能 T 型三分 */
function SkillSplit({
  card,
  details,
  actions,
  locked,
  expanded,
  onOpen,
  onClose,
}: Pick<Props, "card" | "details" | "actions" | "locked" | "expanded" | "onOpen" | "onClose">) {
  const isThree = details.length >= 3
  const trigger = card.trigger && !card.acted && !card.down ? card.trigger : null
  const bp = battlePower(card.face)

  return (
    <div
      className="bcs-split"
      data-count={isThree ? "3" : "2"}
      data-trigger={trigger ?? undefined}
      style={rarityVars(card)}
      inert={locked}
    >
      {/* 底层：严格 50% / 50% 等高；3 技能时上半区左右均分 T 型三分 */}
      <div className="bcs-halves">
        {isThree ? (
          <div className="bcs-top-pair">
            <HalfCell detail={details[0]!} action={actions[0]} onClose={onClose} />
            <HalfCell detail={details[1]!} action={actions[1]} onClose={onClose} />
          </div>
        ) : (
          <HalfZone
            detail={details[0]}
            action={actions[0]}
            position="top"
            showHelp
            onOpen={onOpen}
            onClose={onClose}
          />
        )}

        <HalfZone
          detail={isThree ? details[2] : details[1]}
          action={isThree ? actions[2] : actions[1]}
          position="bottom"
          showHelp={isThree}
          onOpen={onOpen}
          onClose={onClose}
        />
      </div>

      {/* 顶层居中：夹层迷你角色卡（骑跨在上下两区缝隙之上） */}
      <button
        {...pointerCommand}
        type="button"
        className="bcs-mini"
        aria-label={`查看 ${card.name} 的技能详情`}
        aria-expanded={expanded}
        data-sfx="none"
        onClick={onOpen}
      >
        <Art src={card.face.art} className="bcs-mini__art" />
        <span className="bcs-mini__fallback" aria-hidden><JobGlyph job={card.job} /></span>
        <span className="bcs-mini__job" aria-hidden><JobGlyph job={card.job} /></span>
        <span className="bcs-mini__foot">
          <span className="bcs-mini__name">{card.name}</span>
          <span className="bcs-mini__bp"><i>BP</i><b>{bp.toLocaleString("en-US")}</b></span>
        </span>
      </button>

      {trigger && (
        <div className="bcs-split__trigger">
          <TriggerReadout trigger={trigger} label={triggerLabel(trigger)} />
        </div>
      )}
    </div>
  )
}

/**
 * 战斗卡槽里的技能层，两种模式共用同一份技能数据：
 * panel（默认）——点卡牌后在卡面原位铺开高可读深色技能详情态；
 * split——严格复刻《兰斯10》的上下 50%/50% 对半拆分 + 居中夹层迷你角色卡，点 `?` 或小卡打开详情态。
 */
export function BattleCardSkills(props: Props) {
  const { view, expanded } = props
  return (
    <>
      {view === "split" && <SkillSplit {...props} />}
      <SkillPanel {...props} expanded={expanded} />
    </>
  )
}
