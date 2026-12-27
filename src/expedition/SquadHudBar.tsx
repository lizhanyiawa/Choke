import { useState, type CSSProperties, type RefObject } from "react"
import { FiChevronUp, FiGift, FiHelpCircle, FiMessageCircle, FiTarget, FiUsers } from "react-icons/fi"

import { BentGauge } from "@/battle/view/BentGauge"
import { JobGlyph } from "@/card/CardFace"
import { GameCardFace } from "@/card/GameCardFace"
import { RARITY_LABEL, starStates } from "@/card/data"
import { JOB_COLOR } from "@/expedition/metrics"
import type { DrawerId, SquadCard } from "@/expedition/RunDrawers"
import { jobName } from "@/i18n/labels"
import { useT } from "@/i18n/messages"
import type { RunMenu } from "./RunView"

const MAX_LINEUP_SLOTS = 7

/** 精简卡面模式：保留稀有度发光金属框、职业角标、等级/星级与单行卡名；悬停上方弹出完整大卡预览 */
function SquadMiniCard({
  entry,
  slotIndex,
  onOpenSquad,
}: {
  entry: SquadCard
  slotIndex: number
  onOpenSquad: () => void
}) {
  const t = useT()
  const { face, bp } = entry
  const [broken, setBroken] = useState(false)
  const art = !broken ? face.art : undefined
  const stars = starStates(face)

  return (
    <div className="xp-mini-card-slot" style={{ "--card-i": slotIndex } as CSSProperties}>
      <button
        type="button"
        className="xp-mini-card"
        data-rarity={face.rarity}
        data-hero={face.isHero || undefined}
        data-mirror={face.isMirror || undefined}
        aria-label={`${face.name} · ${RARITY_LABEL[face.rarity]} · ${jobName(face.job, t)} · Lv.${face.level} · 战力 ${bp.toLocaleString("en-US")}`}
        onClick={onOpenSquad}
      >
        <span className="xp-mini-card__frame" aria-hidden />
        <div className="xp-mini-card__art">
          {art ? (
            <img
              src={art}
              alt=""
              draggable={false}
              loading="lazy"
              decoding="async"
              referrerPolicy="no-referrer"
              onError={() => setBroken(true)}
            />
          ) : (
            <span className="xp-mini-card__fallback" aria-hidden>
              <JobGlyph job={face.job} />
            </span>
          )}
        </div>

        <div className="xp-mini-card__top" aria-hidden>
          <span className="xp-mini-card__lv bk-num">Lv.{face.level}</span>
          <span
            className="xp-mini-card__job"
            style={{ "--jc": JOB_COLOR[face.job] ?? "var(--bk-dim)" } as CSSProperties}
          >
            <JobGlyph job={face.job} />
          </span>
        </div>

        <div className="xp-mini-card__foot" aria-hidden>
          <div className="xp-mini-card__stars">
            {stars.map((state, i) => (
              <i key={i} data-state={state} />
            ))}
          </div>
          <span className="xp-mini-card__name">{face.name}</span>
        </div>
      </button>

      {/* 悬停/聚焦平滑弹出原版完整大卡牌预览 */}
      <div className="xp-mini-card__preview" aria-hidden>
        <GameCardFace card={face} />
      </div>
    </div>
  )
}

/**
 * 底部左侧轻量功能栏：群聊、战利品、目标、菜单（避开底部居中的 O! 悬浮徽章）
 */
export function BottomLeftHudBar({
  pendingCount,
  objectivesCount,
  metObjectives,
  stars,
  drawer,
  menuOpen,
  menuRef,
  menu,
  atEnd,
  onOpenChat,
  onOpenDrawer,
  onOpenSnapshots,
  onToggleMenu,
  onCloseMenu,
}: {
  pendingCount: number
  objectivesCount: number
  metObjectives: number
  stars: number
  drawer: DrawerId | null
  menuOpen: boolean
  menuRef: RefObject<HTMLDivElement | null>
  menu: RunMenu
  atEnd: boolean
  onOpenChat: () => void
  onOpenDrawer: (id: DrawerId) => void
  onOpenSnapshots: () => void
  onToggleMenu: () => void
  onCloseMenu: () => void
}) {
  const t = useT()

  return (
    <div className="xp-hud-bl" aria-label="远征快捷操作">
      <button
        type="button"
        className="xp-dock"
        data-tutorial-id="run-chat"
        aria-haspopup="dialog"
        onClick={onOpenChat}
      >
        <FiMessageCircle aria-hidden />
        <span>{t("run.chatBtn")}</span>
      </button>

      <button
        type="button"
        className="xp-dock"
        data-tutorial-id="run-loot"
        aria-expanded={drawer === "loot"}
        onClick={() => onOpenDrawer("loot")}
      >
        <FiGift aria-hidden />
        <span>{t("run.loot")}</span>
        <b className="bk-num" data-has={pendingCount > 0 || undefined}>
          {pendingCount}
        </b>
      </button>

      <button
        type="button"
        className="xp-dock"
        data-tutorial-id="run-goals"
        aria-expanded={drawer === "objectives"}
        onClick={() => onOpenDrawer("objectives")}
      >
        <FiTarget aria-hidden />
        <span>{t("run.goals")}</span>
        <b className="bk-num">
          {objectivesCount > 0 ? `${metObjectives}/${objectivesCount}` : `★${stars}`}
        </b>
      </button>

      <div className="xp-menu xp-menu--up" ref={menuRef}>
        <button
          type="button"
          className="xp-dock"
          data-tutorial-id="run-menu"
          aria-label={t("run.menuAria")}
          aria-expanded={menuOpen}
          onClick={onToggleMenu}
        >
          <span>{t("run.menu")}</span>
          <FiChevronUp aria-hidden />
        </button>
        {menuOpen && (
          <div className="xp-menu__list xp-menu__list--up" role="menu">
            <button
              type="button"
              role="menuitem"
              disabled={menu.busy}
              onClick={() => {
                onCloseMenu()
                onOpenSnapshots()
              }}
            >
              快照存档 (3 槽)
            </button>
            <hr className="xp-menu__sep" />
            <button
              type="button"
              role="menuitem"
              disabled={menu.busy}
              onClick={() => {
                onCloseMenu()
                menu.onSuspend()
              }}
            >
              {t("run.saveQuit")}
            </button>
            <button
              type="button"
              role="menuitem"
              disabled={menu.busy}
              onClick={() => {
                onCloseMenu()
                menu.onSettle()
              }}
            >
              {atEnd ? t("run.settleEnd") : t("run.settleEarly")}
            </button>
            <hr className="xp-menu__sep" />
            <button
              type="button"
              role="menuitem"
              className="xp-danger"
              disabled={menu.busy}
              onClick={() => {
                onCloseMenu()
                menu.onAbandon()
              }}
            >
              {t("run.abandon")}
            </button>
          </div>
        )}
      </div>
    </div>
  )
}

/**
 * 右下角视觉底座（经典折角血条 + 透明悬浮，深色科技微霓虹风格）：
 * - 左高右低折角血条 + 左下方超大号当前 HP 数字
 * - 右段上方左对齐完整展示 1~7 张上阵首发精简卡面（未解锁槽位显示极淡虚线轮廓）
 * - 正下方底边停靠「帮助」与「部队编制」按钮
 */
export function SquadHudBar({
  runHp,
  hpBasisTitle,
  squadCards,
  totalPower,
  drawer,
  helpOpen,
  onOpenSquad,
  onToggleHelp,
}: {
  runHp: { current: number; max: number; pct: number }
  hpBasisTitle: string
  squadCards: SquadCard[]
  totalPower: number
  drawer: DrawerId | null
  helpOpen: boolean
  onOpenSquad: () => void
  onToggleHelp: () => void
}) {
  const t = useT()
  const mainCards = squadCards.filter((card) => card.isMain).slice(0, MAX_LINEUP_SLOTS)
  const emptyCount = Math.max(0, MAX_LINEUP_SLOTS - mainCards.length)
  const fillWidth = (444 * runHp.pct) / 100
  const fillX = 4 + (444 - fillWidth)

  return (
    <div className="xp-hud-br" aria-label="队伍与生命状态">
      {/* 上层：左对齐锚定在右段平直台阶起点，完整容纳 7 张精简卡面 */}
      <div className="xp-hud-br__portraits" data-no-light>
        {mainCards.map((card, i) => (
          <SquadMiniCard key={card.userCardId} entry={card} slotIndex={i} onOpenSquad={onOpenSquad} />
        ))}
        {Array.from({ length: emptyCount }, (_, i) => (
          <div
            key={`empty-${i}`}
            className="xp-mini-card-slot xp-mini-card-slot--empty"
            style={{ "--card-i": mainCards.length + i } as CSSProperties}
            aria-hidden
          >
            <span className="bk-num">{mainCards.length + i + 1}</span>
          </div>
        ))}
      </div>

      {/* 中层：经典左高右低折角血条 + 左下方超大号 HP 数字 */}
      <div
        className="xp-hud-br__gauge-wrap"
        data-tutorial-id="run-hp"
        title={hpBasisTitle}
        role="progressbar"
        aria-label={t("run.teamHp")}
        aria-valuemin={0}
        aria-valuemax={runHp.max || 100}
        aria-valuenow={runHp.current}
      >
        <BentGauge
          side="party"
          pct={runHp.pct}
          fillX={fillX}
          fillWidth={fillWidth}
        />

        <div className="xp-hud-br__hp-readout">
          <span className="xp-hud-br__hp-tag">Hp</span>
          <strong className="xp-hud-br__hp-val bk-num">{runHp.current.toLocaleString("en-US")}</strong>
          <span className="xp-hud-br__hp-sub bk-num">
            / {runHp.max.toLocaleString("en-US")} · 战力 {totalPower.toLocaleString("en-US")}
          </span>
        </div>
      </div>

      {/* 下层：折角血条正下方底边停靠「帮助」与「部队编制」 */}
      <div className="xp-hud-br__actions">
        <button
          type="button"
          className="xp-hud-br__btn"
          aria-expanded={helpOpen}
          onClick={onToggleHelp}
        >
          <FiHelpCircle aria-hidden />
          <span>帮助</span>
        </button>
        <button
          type="button"
          className="xp-hud-br__btn is-primary"
          data-tutorial-id="run-squad"
          aria-expanded={drawer === "squad"}
          onClick={onOpenSquad}
        >
          <FiUsers aria-hidden />
          <span>部队编制</span>
        </button>
      </div>
    </div>
  )
}
