import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { createPortal } from "react-dom"

import { useRunMap, useRunActions } from "@/expedition/useRun"
import type { Notify } from "@/flat/context"
import { RewardChips, rewardLines } from "@/flat/ui/Rewards"
import { useDismiss } from "@/flat/ui/useDismiss"
import { mapName } from "@/i18n/maps"
import { kindLabel } from "@/i18n/labels"
import { getLocale } from "@/i18n/locale"
import { useT } from "@/i18n/messages"
import { nodeTitle } from "@/i18n/nodes"
import { localizeStory } from "@/i18n/stories"
import { BASE_AP_MAX, UPGRADED_AP_MAX } from "@choke/shared/expedition-points"
import type { ExpeditionView } from "@choke/shared/expedition/view"

import { moveExpedition, submitEvent, submitStory } from "@/expedition/api"
import { KIND_LABEL, kindOf } from "@/expedition/layout"
import { runChoreoVars } from "@/expedition/resumeTransition"
import { MapInfoHUD } from "./MapInfoHUD"
import { MapStage } from "./MapStage"
import { RouteDecisionPanel } from "./RouteDecisionPanel"
import { RunChat } from "@/expedition/RunChat"
import { Drawer, LootList, ObjectiveList, SquadGrid, type DrawerId } from "./RunDrawers"
import { BottomLeftHudBar, SquadHudBar } from "./SquadHudBar"
import "./meter.css"
import "./run.css"

export interface RunMenu {
  busy: boolean
  error: string | null
  onSuspend: () => void
  onSettle: () => void
  onAbandon: () => void
}

/**
 * 远征推进主视图：顶栏 HUD + 2.5D 地块地图 + 右侧群聊行动栏（选中格详情从群聊底部弹出）+ 角落抽屉按钮。
 * 扁平页面和桌上铺开的地图共用；notify 由外壳给，群聊窗口挂在 portalRoot（默认 body）。
 */
export function RunView({
  userId,
  view,
  onView,
  menu,
  notify,
  portalRoot,
  enterChoreo,
  onEnterBattle,
}: {
  userId: string
  view: ExpeditionView
  onView: (view: ExpeditionView) => void
  menu: RunMenu
  notify: Notify
  portalRoot?: Element | null
  enterChoreo?: boolean
  onEnterBattle: () => void
}) {
  const t = useT()
  const locale = getLocale()
  /** 当前选中的格子；null = 未手动选中（右侧默认高亮唯一可行路线） */
  const [selected, setSelected] = useState<string | null>(() => (!view.nodeDone && view.battle ? view.position : null))
  const [hovered, setHovered] = useState<string | null>(null)
  const [drawer, setDrawer] = useState<DrawerId | null>(null)
  const [helpOpen, setHelpOpen] = useState(false)
  const [previousPosition, setPreviousPosition] = useState(view.position)
  const { busy, error, setError, act, history, members, chatActive, submitChat, resync } =
    useRunActions(userId, view, onView, notify, t)
  /** 平时手动打开群聊记录（剧情 / 事件时群聊窗口自动弹出，不受它控制） */
  const [historyOpen, setHistoryOpen] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const enterTimer = useRef<number | null>(null)
  const onEnterBattleRef = useRef(onEnterBattle)
  useEffect(() => {
    onEnterBattleRef.current = onEnterBattle
  })
  const menuRef = useRef<HTMLDivElement>(null)
  useDismiss(menuRef, menuOpen, () => setMenuOpen(false))
  const closeDrawer = useCallback(() => setDrawer(null), [])

  useEffect(() => {
    return () => {
      if (enterTimer.current !== null) window.clearTimeout(enterTimer.current)
    }
  }, [])

  if (previousPosition !== view.position) {
    setPreviousPosition(view.position)
    setSelected(!view.nodeDone && view.battle ? view.position : null)
    setHovered(null)
    setHistoryOpen(false)
    setError(null)
  }

  // 威胁 / 血量变化时让顶栏胶囊跳一下
  const [threatBump, setThreatBump] = useState(0)
  const [lastThreat, setLastThreat] = useState(view.difficulty.threat)
  if (lastThreat !== view.difficulty.threat) {
    setLastThreat(view.difficulty.threat)
    setThreatBump((value) => value + 1)
  }

  const {
    layout, fog, choices, safeSelected,
    diff, runHp, objectives, metObjectives, squadCards, totalPower,
  } = useRunMap(view, selected)

  const moveTo = (targetId: string) => {
    if (!choices.includes(targetId) || busy) return
    if (enterTimer.current !== null) {
      window.clearTimeout(enterTimer.current)
      enterTimer.current = null
    }
    void act(
      () => moveExpedition(userId, targetId),
      (next, previousTier) => {
        const node = next.map.nodes[next.position]
        if (node) {
          const message = t("run.arrived", { title: nodeTitle(node.title, getLocale()) ?? kindLabel(kindOf(node), t) })
          notify(
            next.difficulty.tier > previousTier
              ? t("run.arrivedThreat", { message, tier: next.difficulty.tier })
              : message,
            next.difficulty.tier > previousTier ? "info" : "success",
          )
        }
        // 一步直达：先让棋盘镜头与光点滑到目标格（约 580ms），再通过 ref 调用最新的 onEnterBattle 切入战斗
        if (!next.nodeDone && next.battle) {
          const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
          if (reduce) {
            onEnterBattleRef.current()
            return
          }
          enterTimer.current = window.setTimeout(() => {
            enterTimer.current = null
            onEnterBattleRef.current()
          }, 580)
        }
      },
    )
  }

  const pending = useMemo(() => rewardLines(view.pending), [view.pending])

  const titleFor = (id: string) => {
    const placed = layout.nodes[id]
    if (!placed) return t("run.here")
    const preview = view.nodePreviews[id]
    const kind = kindOf(placed.node)
    return preview?.encounter && preview.title === KIND_LABEL[kind]
      ? preview.encounter.name
      : nodeTitle(preview?.title ?? placed.node.title, getLocale()) ?? kindLabel(kind, t)
  }

  const localStory = useMemo(() => {
    if (!view.story) return null
    const node = view.map.nodes[view.story.nodeId]
    return localizeStory(view.story, node?.type === "story" ? node.story : undefined, getLocale())
  }, [view.story, view.map])

  // 当前格处理完、只有一条路：自动选中那一格（只在刚处理完时做一次）
  const soloTarget = view.nodeDone && !view.atEnd && choices.length === 1 ? choices[0]! : null
  const [soloShownFor, setSoloShownFor] = useState<string | null>(null)
  if (soloTarget && soloShownFor !== `${view.position}>${soloTarget}`) {
    setSoloShownFor(`${view.position}>${soloTarget}`)
    setSelected(soloTarget)
  }

  const chatOpen = chatActive || historyOpen

  // 回车：选中可前往的格子、或只有一条路时直接出发；Esc：取消选中 / 关帮助（剧情 / 事件进行时由群聊接管按键）
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (chatOpen || drawer || busy) return
      if (event.target instanceof HTMLElement && event.target.closest("button, [role=button], input, textarea")) return
      if (event.key === "Escape") {
        if (helpOpen) {
          setHelpOpen(false)
          return
        }
        if (safeSelected !== null) {
          setSelected(null)
          return
        }
      }
      if (event.key !== "Enter") return
      const target =
        safeSelected !== null && choices.includes(safeSelected) ? safeSelected : choices.length === 1 ? choices[0]! : null
      if (target) {
        event.preventDefault()
        moveTo(target)
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  })

  const hpBasisTitle = runHp.fromActiveBattle
    ? t("run.hpBasisFight", { n: runHp.slotCount })
    : t("run.hpBasisPool", { n: runHp.slotCount })

  // 群聊记录窗口：Esc 关闭（剧情 / 事件进行中必须回答，不能关）
  useEffect(() => {
    if (!historyOpen || chatActive) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setHistoryOpen(false)
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [historyOpen, chatActive])

  return (
    <section
      className="xp-run"
      data-choreo={enterChoreo ? "true" : undefined}
      style={enterChoreo ? runChoreoVars() : undefined}
      aria-label={t("run.inProgress", { name: mapName(view.mapId, view.map.name) })}
    >
      {(error ?? menu.error) && (
        <div className="bk-error xp-run__error" role="alert">
          {error ?? menu.error}
        </div>
      )}

      <div className="xp-run__body" inert={chatOpen}>
      <section className="xp-run__stage" data-tutorial-id="run-map" aria-label={t("run.mapAria")}>
        <MapStage
          layout={layout}
          position={view.position}
          nodeDone={view.nodeDone}
          mapBgImage={view.map.bgImage}
          fog={fog}
          pickable={choices}
          selected={safeSelected}
          hovered={hovered}
          previews={view.nodePreviews}
          busy={busy}
          onSelect={setSelected}
          onHover={setHovered}
          onClear={() => setSelected(null)}
          onGo={moveTo}
        />

        {/* 左上角：开放式科技地图信息 HUD */}
        <MapInfoHUD
          view={view}
          diff={diff}
          threatBump={threatBump}
        />

        {/* 右侧固定：路线决策选项栏 */}
        {!chatOpen && (
          <RouteDecisionPanel
            view={view}
            layout={layout}
            fog={fog}
            choices={choices}
            selected={safeSelected}
            hovered={hovered}
            diff={diff}
            busy={busy}
            menu={menu}
            titleFor={titleFor}
            onSelect={setSelected}
            onHover={setHovered}
            onGo={moveTo}
            onEnterBattle={onEnterBattle}
          />
        )}

        {/* 左下角：群聊 / 战利品 / 目标 / 菜单 */}
        <BottomLeftHudBar
          pendingCount={pending.length}
          objectivesCount={objectives.length}
          metObjectives={metObjectives}
          stars={view.stars}
          drawer={drawer}
          menuOpen={menuOpen}
          menuRef={menuRef}
          menu={menu}
          atEnd={view.atEnd}
          onOpenChat={() => setHistoryOpen(true)}
          onOpenDrawer={setDrawer}
          onToggleMenu={() => setMenuOpen((open) => !open)}
          onCloseMenu={() => setMenuOpen(false)}
        />

        {/* 右下角：大号 HP + 出战卡牌缩略列 + 部队编制 + 帮助 */}
        <SquadHudBar
          runHp={runHp}
          hpBasisTitle={hpBasisTitle}
          squadCards={squadCards}
          totalPower={totalPower}
          drawer={drawer}
          helpOpen={helpOpen}
          onOpenSquad={() => setDrawer("squad")}
          onToggleHelp={() => setHelpOpen((open) => !open)}
        />
      </section>
      </div>

      {/* 群聊窗口：剧情 / 事件时自动弹出，回答完自动关；平时从「群聊」按钮打开看记录。
          挂到外壳根上，才能盖住顶栏；四周留出压暗的地图，像弹出一部小手机 */}
      {chatOpen &&
        createPortal(
        <div className="xp-chat-modal" role="dialog" aria-modal="true" aria-label={t("run.chatAria", { name: mapName(view.mapId, view.map.name) })}>
          <div className="xp-chat-modal__scrim" onClick={chatActive ? undefined : () => setHistoryOpen(false)} aria-hidden />
          <div className="xp-phone">
            <div className="xp-phone__screen">
              <div className="xp-phone__status" aria-hidden>
                <b>{new Date().toLocaleTimeString(locale === "en" ? "en-US" : "zh-CN", { hour: "2-digit", minute: "2-digit" })}</b>
                <i className="xp-phone__island" />
                <span className="xp-phone__signal">
                  <i />
                  <i />
                  <i />
                  <i />
                </span>
                <span className="xp-phone__battery">
                  <i />
                </span>
              </div>
            <RunChat
              t={t}
              renderReward={(reward) => <RewardChips lines={rewardLines(reward)} />}
              runId={view.id}
              title={mapName(view.mapId, view.map.name)}
              members={members}
              history={history}
              onClose={chatActive ? undefined : () => setHistoryOpen(false)}
              story={chatActive ? localStory : null}
              event={chatActive ? view.event : null}
              busy={busy}
              teamMaxHp={runHp.max}
              error={chatActive ? error : null}
              onResync={chatActive ? () => void resync() : undefined}
              onStory={(picked, transcript) => {
                void submitChat(view.story!.nodeId, transcript, () => submitStory(userId, picked))
              }}
              onEvent={(choice, transcript) => {
                void submitChat(view.event!.nodeId, transcript, () => submitEvent(userId, choice))
              }}
            />
              <i className="xp-phone__home" aria-hidden />
            </div>
          </div>
        </div>,
        portalRoot ?? document.body,
      )}

      {drawer === "squad" && (
        <Drawer
          side="bottom"
          title={t("run.squadTitle")}
          onClose={closeDrawer}
          meta={
            <>
              <span>
                {t("run.baseHp")} <b className="bk-num">{runHp.max.toLocaleString("en-US")}</b>
              </span>
              <span>
                {t("run.slotsLabel")} <b className="bk-num">{view.allocation.slots}</b> {t("run.slotUnit")} · AP{" "}
                <b className="bk-num">{view.allocation.apUpgrade ? UPGRADED_AP_MAX : BASE_AP_MAX}</b>
              </span>
              <span>
                {t("run.totalPower")} <b className="bk-num">{totalPower.toLocaleString("en-US")}</b>
              </span>
            </>
          }
        >
          <p className="bk-note">{t("run.squadNote")}</p>
          <SquadGrid cards={squadCards} />
        </Drawer>
      )}
      {drawer === "loot" && (
        <Drawer side="right" title={t("run.loot")} onClose={closeDrawer}>
          <LootList lines={pending} />
        </Drawer>
      )}
      {drawer === "objectives" && (
        <Drawer side="right" title={t("run.goals")} onClose={closeDrawer}>
          <ObjectiveList items={objectives} />
        </Drawer>
      )}
      {helpOpen && (
        <Drawer side="right" title="远征操作说明" onClose={() => setHelpOpen(false)}>
          <div className="xp-help-body">
            <section>
              <h4>棋盘与信息总览</h4>
              <ul>
                <li>左上角展示当前章节与模式、探索星数进度、威胁档位及本章有利属性。</li>
                <li>等距棋盘以发光棋子 <b>YOU</b> 标记当前所在位置，前方分支会以不同配色路径标出。</li>
                <li>右侧「路线选择」面板会列出所有可行分支与锁定分支；悬停或点击卡片可与棋盘高亮双向联动。</li>
                <li>左键拖拽可平移视野，鼠标滚轮可缩放棋盘；偏移后可点击左下「回到当前位置」复位。</li>
              </ul>
            </section>
            <section>
              <h4>快捷键</h4>
              <ul>
                <li><kbd>Enter</kbd>：确认前往当前选中的路线（仅有一条路线时直接出发）。</li>
                <li><kbd>Esc</kbd>：取消当前选中或关闭弹窗。</li>
                <li><kbd>Space</kbd> / <kbd>1–4</kbd>：在剧情群聊中推进对话或快速选择回复。</li>
              </ul>
            </section>
          </div>
        </Drawer>
      )}
    </section>
  )
}
