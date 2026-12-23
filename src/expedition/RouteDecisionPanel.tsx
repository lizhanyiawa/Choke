import type { CSSProperties } from "react"
import { FiArrowRight, FiCompass, FiCornerDownLeft, FiLock, FiShield } from "react-icons/fi"
import type { DifficultyStatus } from "@choke/shared/expedition/difficulty"
import { clampThreat, tierOf } from "@choke/shared/expedition/difficulty"
import type { ExpeditionView } from "@choke/shared/expedition/view"

import { LaneBadge } from "@/expedition/LaneBadge"
import { kindOf, type FogNode, type FogWindow, type MapLayout } from "@/expedition/layout"
import { ROUTE_PALETTE } from "@/expedition/mapCoords"
import { enemyTierName, kindLabel } from "@/i18n/labels"
import { useT } from "@/i18n/messages"
import { KindBadge } from "./NodeIcon"
import type { RunMenu } from "./RunView"

/**
 * 右侧固定「路线决策」面板（参考兰斯 10 右侧路线卡片区，去明牌、留悬念）：
 * - 只展示路线颜色标识、节点类型徽章、简短标题与 1~2 句方向提示
 * - 不提前剧透敌人具体血量、弱点列表、星级条件或逐项数值奖励
 */
export function RouteDecisionPanel({
  view,
  layout,
  fog,
  choices,
  selected,
  hovered,
  diff,
  busy,
  menu,
  titleFor,
  onSelect,
  onHover,
  onGo,
  onEnterBattle,
}: {
  view: ExpeditionView
  layout: MapLayout
  fog: FogWindow
  choices: readonly string[]
  selected: string | null
  hovered: string | null
  diff: DifficultyStatus
  busy: boolean
  menu: RunMenu
  titleFor: (id: string) => string
  onSelect: (id: string) => void
  onHover: (id: string | null) => void
  onGo: (id: string) => void
  onEnterBattle: () => void
}) {
  const t = useT()
  const nextEntries = fog.nodes.filter((entry) => entry.visibility === "next")
  const selectedEntry = selected ? fog.byId[selected] : undefined

  // 1. 当前格有未完成的战斗（如中途返回或战败重试）：只显示遭遇入口，不剧透详细数值
  if (!view.nodeDone && view.battle) {
    const battle = view.battle
    const enemy = battle.encounter.enemy
    const currentPlaced = layout.nodes[view.position]
    const kind = currentPlaced ? kindOf(currentPlaced.node) : "battle"
    const preview = view.nodePreviews[view.position]

    return (
      <aside className="xp-route-panel" aria-label="当前遭遇">
        <header className="xp-route-panel__head">
          <span className="xp-route-panel__eyebrow">
            <FiShield aria-hidden />
            当前遭遇 · {kindLabel(kind, t)}
          </span>
          <span className="xp-route-panel__count bk-num">
            STEP {String(currentPlaced ? Math.round(currentPlaced.col) + 1 : 1).padStart(2, "0")}
          </span>
        </header>

        <div className="xp-route-panel__list">
          <article className={`xp-route-card is-active xp-k-${kind}`}>
            <div className="xp-route-card__top">
              <KindBadge kind={kind} />
              <div className="xp-route-card__title">
                <b>{titleFor(view.position)}</b>
                <small>
                  {enemy.name} · {enemyTierName(enemy.tier, t)}
                </small>
              </div>
            </div>

            {preview?.hint && <p className="xp-route-card__hint">{preview.hint}</p>}

            <button
              type="button"
              className="bk-btn bk-btn--main xp-route-card__go"
              disabled={busy}
              onClick={onEnterBattle}
            >
              <span>
                {battle.status === "lost"
                  ? t("detail.retry")
                  : battle.lineup.length > 0
                    ? t("detail.continue")
                    : t("detail.enter")}
              </span>
              <FiArrowRight aria-hidden />
            </button>
          </article>
        </div>
      </aside>
    )
  }

  // 2. 到达终点或当前无路可走
  if (view.nodeDone && (view.atEnd || nextEntries.length === 0)) {
    return (
      <aside className="xp-route-panel" aria-label="远征结算">
        <header className="xp-route-panel__head">
          <span className="xp-route-panel__eyebrow">
            <FiCompass aria-hidden />
            {view.atEnd ? "抵达终点" : "当前节点"}
          </span>
        </header>
        <div className="xp-route-panel__list">
          <article className="xp-route-card is-active">
            <div className="xp-route-card__top">
              <div className="xp-route-card__title">
                <b>{titleFor(view.position)}</b>
                <small>{view.atEnd ? "前方已无更多节点，可以完成本次远征并结算战利品。" : "当前没有可继续前进的路线。"}</small>
              </div>
            </div>
            <div className="xp-route-panel__actions">
              {!view.atEnd && (
                <button type="button" className="bk-btn" disabled={menu.busy} onClick={menu.onSuspend}>
                  {t("run.saveQuit")}
                </button>
              )}
              <button type="button" className="bk-btn bk-btn--main xp-route-card__go" disabled={menu.busy} onClick={menu.onSettle}>
                <span>{view.atEnd ? t("run.settleEnd") : t("run.settleEarly")}</span>
                <FiArrowRight aria-hidden />
              </button>
            </div>
          </article>
        </div>
      </aside>
    )
  }

  // 3. 展示所有可达的下一步分支卡片（简洁决策：路线色条 + 类型徽章 + 标题 + 简短提示）
  const routeList: FogNode[] = nextEntries

  return (
    <aside className="xp-route-panel" aria-label="路线决策">
      <header className="xp-route-panel__head">
        <span className="xp-route-panel__eyebrow">
          <FiCompass aria-hidden />
          路线选择
        </span>
        <span className="xp-route-panel__count bk-num">
          {choices.length} / {routeList.length} 可行
        </span>
      </header>

      {selectedEntry?.visibility === "past" && (
        <div className="xp-route-past-banner">
          <span>正在回看已走过：{titleFor(selectedEntry.placed.id)}</span>
          <button type="button" onClick={() => onSelect(view.position)}>
            返回
          </button>
        </div>
      )}

      <div className="xp-route-panel__list">
        {routeList.map((entry, idx) => {
          const id = entry.placed.id
          const kind = kindOf(entry.placed.node)
          const preview = view.nodePreviews[id]
          const canMove = choices.includes(id)
          const isSelected = selected === id || (selected === null && routeList.length === 1 && canMove)
          const isHovered = hovered === id
          const tone = ROUTE_PALETTE[idx % ROUTE_PALETTE.length]!
          const delta = preview?.threat ?? entry.placed.node.threat ?? 0
          const nextTier = delta !== 0 ? tierOf(clampThreat(diff.threat + delta), diff) : diff.tier

          return (
            <article
              key={id}
              className={`xp-route-card xp-k-${kind}${isSelected ? " is-active" : ""}${isHovered ? " is-hovered" : ""}${entry.locked ? " is-locked" : ""}`}
              style={{ "--route-c": entry.locked ? "var(--bk-dim)" : tone.color } as CSSProperties}
              onMouseEnter={() => onHover(id)}
              onMouseLeave={() => onHover(null)}
              onClick={() => onSelect(id)}
            >
              <div className="xp-route-card__bar">
                <span className="xp-route-card__badge">
                  {routeList.length > 1 ? `路线 ${tone.label}` : "前方路线"}
                </span>
                <span className="xp-route-card__kind">{kindLabel(kind, t)}</span>
                {delta !== 0 && (
                  <span className={`xp-route-card__threat ${delta > 0 ? "is-warn" : "is-good"}`}>
                    威胁 {delta > 0 ? `+${delta}` : delta}
                    {nextTier !== diff.tier ? ` (→${nextTier}档)` : ""}
                  </span>
                )}
              </div>

              <div className="xp-route-card__top">
                <KindBadge kind={kind} />
                <div className="xp-route-card__title">
                  <b>{titleFor(id)}</b>
                  <small>
                    {preview?.hint ??
                      (kind === "event"
                        ? t("detail.eventOpen")
                        : kind === "story"
                          ? t("detail.storyOpen")
                          : t("detail.nodeOpen"))}
                  </small>
                </div>
              </div>

              {preview?.lane && <LaneBadge lane={preview.lane} />}

              {entry.locked ? (
                <div className="xp-route-card__lock">
                  <FiLock aria-hidden />
                  <span>{t("detail.blockedNote")}</span>
                </div>
              ) : (
                <button
                  type="button"
                  className={`bk-btn ${isSelected ? "bk-btn--main" : ""} xp-route-card__go`}
                  disabled={busy || !canMove}
                  onClick={(event) => {
                    event.stopPropagation()
                    onGo(id)
                  }}
                >
                  <span>{canMove ? t("detail.go") : t("detail.resolveFirst")}</span>
                  {canMove && <kbd><FiCornerDownLeft aria-hidden /></kbd>}
                </button>
              )}
            </article>
          )
        })}
      </div>
    </aside>
  )
}
