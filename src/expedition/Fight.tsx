import { Suspense, useState } from "react"
import { createPortal } from "react-dom"

import { ClassicStage, ModernStage, readBattleUiMode, saveBattleUiMode, type BattleUiMode } from "@/battle/stages"
import { expeditionIsTutorial, type BattleHostHooks } from "@/battle/host"
import { FlatDialog } from "@/flat/ui/FlatDialog"
import { RewardChips, rewardLines } from "@/flat/ui/Rewards"
import { useT } from "@/i18n/messages"
import type { ExpeditionView } from "@choke/shared/expedition/view"
import { useFight } from "@/expedition/useFight"
import { retryBattle, submitLineup } from "@/expedition/api"
import "./run.css"

interface FightProps {
  userId: string
  userName: string
  view: ExpeditionView
  onView: (view: ExpeditionView) => void
  onExit: () => void
  onSettle: () => void
  onAbandon: () => void
  /** 加在全屏层根节点上（桌面用 "hud" 换成 HUD 色板） */
  className?: string
}

/** 出征战斗运行在 body 的全屏层中；操作仍由同一引擎重放并按队列上传。 */
export function Fight({ userId, userName, view, onView, onExit, onSettle, onAbandon, className }: FightProps) {
  const battleView = view.battle!
  const t = useT()
  const [uiMode, setUiMode] = useState<BattleUiMode>(() => readBattleUiMode())
  const {
    state, serverStatus, synced, won, missingPoolCards, working, pending,
    actionError, syncError, confirmLeave, setConfirmLeave, leave, act, play, pump, guard,
  } = useFight(userId, view, onView, onExit, t, userName)
  const isFreshFight =
    serverStatus !== "won" &&
    serverStatus !== "lost" &&
    state.phase === "player" &&
    state.turn === 1 &&
    state.defenseTier === 0 &&
    !state.cards.some((c) => c.acted || c.thisTurnSkills.length > 0)
  const rematch = () =>
    void guard(async () => {
      const fresh = await retryBattle(userId)
      if (fresh.battle && fresh.battle.lineup.length === 0) {
        const fallback = view.pool.slice(0, view.allocation.slots).map((c) => c.userCardId)
        const lineup = battleView.lineup.length === view.allocation.slots ? battleView.lineup : fallback
        onView(await submitLineup(userId, lineup))
        return
      }
      onView(fresh)
    })
  const battleSeed = String(battleView.seed ?? "")
  const [startedSeed, setStartedSeed] = useState<string | null>(() => (isFreshFight ? null : battleSeed))
  const showPrepare = isFreshFight && startedSeed !== battleSeed
  const prepareDeck = state.cards.map((c) => c.face)
  const host: BattleHostHooks = {
    exitLabel: t("fight.exitLabel"),
    onExit: () => void leave(),
    canRestart: false,
    syncNote:
      syncError ? (
        <>
          <b>{pending > 0 ? t("fight.unsavedTitle") : t("fight.stateBad")}</b>
          <span>
            {syncError}
            {pending > 0 ? t("fight.pendingSteps", { n: pending }) : ""}
          </span>
          {pending > 0 && (
            <button type="button" onClick={() => void pump()} data-sfx="none">
              {t("fight.retryUpload")}
            </button>
          )}
        </>
      ) : undefined,
    resultNote: won ? (
      <WinNote view={view} recorded={serverStatus === "won" && synced} syncError={syncError} />
    ) : (
      <>{syncError ?? (serverStatus === "lost" ? t("fight.lostNote") : t("fight.recording"))}</>
    ),
    resultActions: won ? (
      <>
        {syncError && <button type="button" onClick={() => void pump()} data-sfx="none">{t("fight.retryUpload")}</button>}
        <button type="button" disabled={working || serverStatus !== "won" || !synced} onClick={rematch} data-sfx="none">重打本战</button>
        <button type="button" className="xp-fight-btn--primary" disabled={serverStatus !== "won" || !synced} onClick={onExit} data-sfx="none">{t("fight.continue")}</button>
      </>
    ) : (
      <>
        {syncError && <button type="button" onClick={() => void pump()} data-sfx="none">{t("fight.retryUpload")}</button>}
        <button
          type="button"
          className="xp-fight-btn--primary"
          disabled={working || serverStatus !== "lost" || !synced}
          onClick={rematch}
          data-sfx="none"
        >
          {t("fight.retrySeed")}
        </button>
        <button type="button" disabled={working || serverStatus !== "lost" || !synced} onClick={onSettle} data-sfx="none">{t("run.settleEarly")}</button>
        <button type="button" className="xp-fight-btn--danger" disabled={working} onClick={onAbandon} data-sfx="none">{t("fight.abandon")}</button>
      </>
    ),
  }

  const switchUi = () => {
    const next: BattleUiMode = uiMode === "classic" ? "modern" : "classic"
    saveBattleUiMode(next)
    setUiMode(next)
  }
  const Stage = uiMode === "modern" ? ModernStage : ClassicStage
  const noop = () => undefined

  if (missingPoolCards.length > 0) {
    return createPortal(
      <div className={`xp-fight-screen${className ? ` ${className}` : ""}`}>
        <div className="xp-fight-loading" role="alert">
          <p>{t("fight.missingCards", { n: missingPoolCards.length })}</p>
          <p className="bk-note">{t("fight.missingHint")}</p>
          <button type="button" className="bk-btn" onClick={onExit}>
            ‹ {t("fight.exitLabel")}
          </button>
        </div>
      </div>,
      document.body,
    )
  }

  return createPortal(
    <div className={`xp-fight-screen${className ? ` ${className}` : ""}`}>
      <Suspense fallback={<div className="xp-fight-loading" role="status">{t("fight.loading")}</div>}>
        <Stage
          battle={showPrepare ? null : state}
          playerName={userName}
          deck={prepareDeck}
          bench={state.bench}
          partyHp={{ current: state.teamHp, max: state.teamHpMax }}
          apMax={state.apMax}
          encounter={battleView.encounter}
          encounters={[]}
          tutorial={expeditionIsTutorial(view.mapId)}
          actionError={actionError}
          onSelectStage={noop}
          onStart={() => setStartedSeed(battleSeed)}
          autoIntro={false}
          onPlay={play}
          onDefend={(tier) => act({ type: "defend", tier })}
          onSwap={(slot, benchUid) => act({ type: "swap", slot, benchUid })}
          onEndTurn={() => act({ type: "endTurn" })}
          onRestart={noop}
          onSwitchUi={switchUi}
          host={host}
        />
      </Suspense>
      {confirmLeave && <FlatDialog title={t("fight.leaveTitle")} onClose={() => setConfirmLeave(false)}>
        <p>{t("fight.leaveBody")}</p>
        <div className="xp-dialog-actions">
          <button type="button" className="bk-btn bk-btn--ghost" onClick={() => setConfirmLeave(false)}>{t("fight.stay")}</button>
          <button type="button" className="bk-btn bk-btn--main" onClick={onExit}>{t("fight.leave")}</button>
        </div>
      </FlatDialog>}
    </div>,
    document.body,
  )
}

/** 胜利结算的说明：3 张横向大数字卡片（金币 / 经验池 / 出战卡经验）+ 可选额外掉落 */
function WinNote({
  view,
  recorded,
  syncError,
}: {
  view: ExpeditionView
  recorded: boolean
  syncError: string | null
}) {
  const t = useT()
  const battle = view.battle!
  const loot = battle.loot
  const pending = view.pending
  const extraLoot = rewardLines({
    ...(loot.essence ? { essence: loot.essence } : {}),
    ...(loot.items?.length ? { items: loot.items } : {}),
    ...(loot.packs?.length ? { packs: loot.packs } : {}),
    ...(loot.cards?.length ? { cards: loot.cards } : {}),
  })
  const cards = [
    { key: "coins", label: t("fight.lootCoins"), got: loot.coins ?? 0, total: pending.coins ?? 0, tone: "is-gold" },
    { key: "expPool", label: t("fight.lootExpPool"), got: loot.expPool ?? 0, total: pending.expPool ?? 0, tone: "is-cyan" },
    { key: "cardExp", label: t("fight.lootCardExp"), got: loot.cardExp ?? 0, total: pending.cardExp ?? 0, tone: "is-pink" },
  ] as const

  return (
    <div className="xp-fight-win">
      {(!recorded || syncError) && (
        <p className="bk-note">{syncError ?? t("fight.recording")}</p>
      )}
      <div className="xp-fight-win__cards">
        {cards.map((item) => (
          <div key={item.key} className={`xp-fight-win__card ${item.tone}`}>
            <span>{item.label}</span>
            <b className="bk-num">+{item.got.toLocaleString("en-US")}</b>
            <small className="bk-num">{t("fight.lootTotal", { n: item.total.toLocaleString("en-US") })}</small>
          </div>
        ))}
      </div>
      {extraLoot.length > 0 && (
        <div className="xp-fight-win__loot">
          <span className="bk-note">{t("fight.lootExtra")}</span>
          <RewardChips lines={extraLoot} />
        </div>
      )}
    </div>
  )
}

