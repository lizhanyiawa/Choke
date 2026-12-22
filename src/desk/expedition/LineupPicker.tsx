import { useMemo, useRef, useState, type CSSProperties } from "react"

import { playSfx } from "@/audio/sfx"
import { battlePower } from "@/card/data"
import { CardDragLayer } from "@/desk/shell/DragGhost"
import { CardDetail } from "@/desk/panels/cards/DeskCardDetail"
import { fetchUserCards, type ApiUserCard } from "@/desk/session/api"
import { submitLineup } from "@/expedition/api"
import { describeStar } from "@choke/shared/battle/stars"
import { recommendText } from "@choke/shared/lineup"
import type { ExpeditionView } from "@choke/shared/expedition/view"

import { makeCardSlots, placeCard, removeCard } from "./cardSlots"
import { initialLineup, saveLineup } from "./memory"
import {
  ELEMENT_COLOR,
  ELEMENT_LABEL,
  cardBattleStats,
  cardElementsOf,
  computeLineupHp,
  formatMult,
  hpTone,
} from "@/expedition/metrics"
import { PickCard, PickSlots, usePickLineup, type PickCardInfo } from "./PickBoard"
import { enemyTierLabel, errorText, titleOf } from "./util"
import "@/expedition/meter.css"
import "./lineup.css"
import { useT } from "@/i18n/messages"

const elementName = (element: string) => ELEMENT_LABEL[element] ?? element

function ElementChip({ element, matched = false }: { element: string; matched?: boolean }) {
  return (
    <span className="xp-line__el" data-matched={matched || undefined}>
      <i style={{ "--c": ELEMENT_COLOR[element] ?? "var(--bk-dim)" } as CSSProperties} aria-hidden />
      {elementName(element)}
      {matched && <em aria-hidden>✓</em>}
    </span>
  )
}

/**
 * 战前布阵：上面敌我对峙情报，中间上场槽位，下面这次带出来的卡。
 * - 第一场空着让玩家自己配；之后默认摆上一场的阵容（只记这一局，见 memory.ts）。
 * - 卡池拖到槽：空槽补上、有卡的槽换下去；槽之间拖：交换；槽里拖回卡池：下场。点一下也能上 / 下。
 */
export function LineupPicker({
  userId,
  view,
  onView,
  onBack,
  onBusyChange,
  className,
}: {
  userId: string
  view: ExpeditionView
  onView: (view: ExpeditionView) => void
  onBack: () => void
  onBusyChange?: (busy: boolean) => void
  className?: string
}) {
  const t = useT()
  const battle = view.battle!
  const slots = view.allocation.slots
  const rows = useMemo(
    () =>
      view.pool
        .map((entry) => {
          const stats = cardBattleStats(entry.face, entry.userCardId)
          return {
            id: entry.userCardId,
            face: entry.face,
            power: battlePower(entry.face),
            hp: stats.hpContribution,
            elements: cardElementsOf(entry.face),
          }
        })
        .sort((a, b) => b.power - a.power || a.id - b.id),
    [view.pool],
  )
  const byId = useMemo(() => new Map(rows.map((r) => [r.id, r])), [rows])

  const [picked, setPicked] = useState(() => initialLineup(userId, view))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [detailCard, setDetailCard] = useState<ApiUserCard | null>(null)
  const openDetail = async (id: number) => {
    const row = byId.get(id)
    if (!row) return
    try {
      const res = await fetchUserCards(userId, { q: row.face.name, limit: 60 })
      const hit = res.rows.find((c) => c.userCardId === id)
      if (hit) setDetailCard(hit)
    } catch {
      /* 忽略瞬时拉取失败 */
    }
  }

  const rootRef = useRef<HTMLDivElement>(null)
  usePickLineup(rootRef, picked, setPicked, busy)

  const node = view.map.nodes[view.position]
  const { enemy, stars, summary } = battle.encounter
  const pickedIds = useMemo(() => picked.filter((id) => id !== null), [picked])
  const left = slots - pickedIds.length
  const order = useMemo(() => {
    const out = new Map<number, number>()
    picked.forEach((id, i) => {
      if (id !== null) out.set(id, i + 1)
    })
    return out
  }, [picked])
  const pickedRows = useMemo(
    () => pickedIds.map((id) => byId.get(id)).filter((row) => row !== undefined),
    [byId, pickedIds],
  )

  // 实时随选阵重算开场精确 HP（与进入 Fight 后 battle/types.ts 的 calcTeamHpMax 逐位一致）
  const teamHp = useMemo(
    () => computeLineupHp(pickedRows.map((r) => r.face), battle.hpRatioStart),
    [battle.hpRatioStart, pickedRows],
  )
  const teamPower = useMemo(() => pickedRows.reduce((sum, r) => sum + r.power, 0), [pickedRows])
  const tone = hpTone(teamHp.pct)

  const weaknessSet = useMemo(() => new Set<string>(enemy.weaknesses), [enemy.weaknesses])
  const teamElements = useMemo(() => {
    const set = new Set<string>()
    for (const r of pickedRows) for (const el of r.elements) set.add(el)
    return set
  }, [pickedRows])
  const coveredWeaknesses = enemy.weaknesses.filter((el) => teamElements.has(el))
  const benchCount = Math.max(0, rows.length - slots)

  const cards = useMemo(() => {
    const map = new Map<number, PickCardInfo>()
    for (const r of rows) {
      map.set(r.id, {
        id: r.id,
        face: r.face,
        meta: (
          <>
            <span className="xp-pick__hp">HP {r.hp.toLocaleString("en-US")}</span>
            <span className="xp-pick__power">BP {r.power.toLocaleString("en-US")}</span>
            {r.elements.slice(0, 3).map((el) => (
              <span
                key={el}
                className="xp-pick__el"
                data-matched={weaknessSet.has(el) || undefined}
                style={{ "--c": ELEMENT_COLOR[el] ?? "var(--bk-dim)" } as CSSProperties}
              >
                <i aria-hidden />
                {elementName(el)}
              </span>
            ))}
          </>
        ),
      })
    }
    return map
  }, [rows, weaknessSet])

  /** 点击入队时找第一个空格；拿下卡时不挪动其他卡。 */
  const toggle = (id: number) => {
    if (busy) return
    if (order.has(id)) {
      setPicked((current) => removeCard(current, id))
      playSfx("tick")
      return
    }
    if (left === 0) return
    setPicked((current) => placeCard(current, id, current.indexOf(null)))
    playSfx("deal")
  }

  const go = async () => {
    if (busy || left !== 0) return
    setBusy(true)
    onBusyChange?.(true)
    setError(null)
    try {
      const next = await submitLineup(userId, pickedIds)
      saveLineup(userId, view.id, pickedIds)
      onView(next)
    } catch (reason) {
      setError(errorText(reason))
    } finally {
      setBusy(false)
      onBusyChange?.(false)
    }
  }

  const goLabel = busy
    ? t("desk.expedition.deploying")
    : left > 0
      ? t("desk.expedition.needMore", { left })
      : t("desk.expedition.enterBattle", { toLocaleString: teamHp.current.toLocaleString("en-US"), toLocaleString2: teamHp.max.toLocaleString("en-US") })
  const hpMult = view.difficulty.hpMult

  return (
    <div ref={rootRef} className={`xp-line ${className ?? ""}`}>
      <header className="xp-line__head">
        <button type="button" className="bk-btn bk-btn--sm bk-btn--ghost" disabled={busy} onClick={onBack}>
          {t("desk.expedition.backToMapShort")}
        </button>
        <h2>{node ? titleOf(node) : t("desk.expedition.lineupTitle")}</h2>
        <p className="bk-note">
          {t("desk.expedition.lineupHeader", { length: rows.length, slots, benchCount })}
        </p>
      </header>

      <section className="xp-line__vs" aria-label={t("desk.expedition.matchupAria")}>
        <div className="fl-card xp-line__side">
          <div className="xp-line__side-head">
            <span className="xp-line__side-eyebrow">{t("desk.expedition.allyEyebrow")}</span>
            <span className="xp-line__side-badge bk-num">{t("desk.expedition.apCap", { apMax: battle.apMax })}</span>
          </div>
          <div className="xp-line__hp-hero">
            <strong className="bk-num">
              {pickedRows.length > 0
                ? `${teamHp.current.toLocaleString("en-US")} / ${teamHp.max.toLocaleString("en-US")} HP`
                : t("desk.expedition.dragToSlotsFirst")}
            </strong>
            <span className="bk-num">{teamHp.pct}%</span>
          </div>
          <div
            className="xp-meter"
            style={{ "--p": teamHp.pct } as CSSProperties}
            data-tone={tone}
            role="progressbar"
            aria-label={t("desk.expedition.allyHpAria")}
            aria-valuemin={0}
            aria-valuemax={teamHp.max || 100}
            aria-valuenow={teamHp.current}
          />
          <div className="xp-line__ally-stats">
            <span>
              {t("desk.expedition.squadPower")} <b className="bk-num">{teamPower.toLocaleString("en-US")} BP</b>
            </span>
            <span>
              {t("desk.expedition.threat")} <b className="bk-num">{t("desk.expedition.tierN", { tier: view.difficulty.tier })}</b>
            </span>
          </div>
          <div
            className="xp-line__coverage"
            data-state={enemy.weaknesses.length === 0 ? "none" : coveredWeaknesses.length > 0 ? "hit" : "miss"}
          >
            {enemy.weaknesses.length === 0 ? (
              <span>{t("desk.expedition.noKnownWeakness")}</span>
            ) : coveredWeaknesses.length > 0 ? (
              <span>{t("desk.expedition.coversWeakness", { join: coveredWeaknesses.map(elementName).join("、") })}</span>
            ) : (
              <span>{t("desk.expedition.missingWeakness", { join: enemy.weaknesses.map(elementName).join(" / ") })}</span>
            )}
          </div>
        </div>

        <div className="fl-card xp-line__side">
          <div className="xp-line__side-head">
            <div className="xp-line__foe-title">
              <h3>{enemy.name}</h3>
              {enemy.title && <span className="bk-note">{enemy.title}</span>}
            </div>
            <span className="xp-line__tier" data-tier={enemy.tier}>
              {enemyTierLabel(enemy.tier)}
            </span>
          </div>
          <div className="xp-line__foe-hero">
            <strong className="bk-num xp-line__hp">{enemy.stats.hp.toLocaleString("en-US")} HP</strong>
            {hpMult > 1 && <span className="xp-line__mult bk-num">{t("desk.expedition.threatMult", { hpMult: formatMult(hpMult) })}</span>}
            <ElementChip element={enemy.element} />
          </div>
          <div className="xp-line__weak">
            <span className="xp-line__weak-label">{t("desk.expedition.knownWeakness")}</span>
            {enemy.weaknesses.length > 0 ? (
              enemy.weaknesses.map((el) => <ElementChip key={el} element={el} matched={teamElements.has(el)} />)
            ) : (
              <span className="bk-note">{t("desk.expedition.none")}</span>
            )}
            {enemy.hiddenWeaknesses.length > 0 && (
              <span className="xp-line__hidden">{t("desk.expedition.hiddenWeaknesses", { length: enemy.hiddenWeaknesses.length })}</span>
            )}
          </div>
          {summary && <p className="xp-line__summary">{summary}</p>}
          <p className="xp-line__rec">
            <b>{recommendText(battle.encounter.recommend)}</b>
          </p>
          {stars.length > 0 && (
            <ul className="xp-line__stars">
              {stars.map((cond, i) => {
                const { title, target } = describeStar(cond)
                return (
                  <li key={`${cond.type}-${i}`}>
                    <span className="xp-line__star-no" aria-hidden>
                      ★{i + 1}
                    </span>
                    <b>{title}</b>
                    <span>{target}</span>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      </section>

      <section className="fl-card xp-line__team" aria-label={t("desk.expedition.lineupAria")}>
        <div className="xp-line__team-head">
          <h3>{t("desk.expedition.inPlay")}</h3>
          <span className="xp-line__count" aria-live="polite">
            <b className="bk-num">
              {pickedIds.length} / {slots}
            </b>{t("desk.expedition.orderIsSlotOrder")}
          </span>
        </div>
        <div className="xp-line__team-body">
          <PickSlots
            slots={slots}
            cards={picked}
            byId={cards}
            onTap={toggle}
            onDetail={(id) => void openDetail(id)}
            marks={(index) => {
              const id = picked[index]
              const r = id === null ? undefined : byId.get(id)
              return (
                <span className="xp-pickslot__mark bk-num" data-tone={r ? "good" : undefined}>
                  {r ? `+${r.hp.toLocaleString("en-US")} HP` : t("desk.expedition.emptySlot")}
                </span>
              )
            }}
          />
          <div className="xp-line__go">
            {error && (
              <p className="bk-error" role="alert">
                {error}
              </p>
            )}
            <button
              type="button"
              className="bk-btn bk-btn--main bk-btn--block xp-line__start"
              disabled={busy || left > 0}
              onClick={go}
            >
              {goLabel}
            </button>
            <div className="xp-line__tools">
              <button
                type="button"
                className="bk-btn bk-btn--sm"
                disabled={busy}
                onClick={() => setPicked(makeCardSlots(slots, rows.slice(0, slots).map((r) => r.id)))}
              >
                {t("desk.expedition.autoPickStrongest")}
              </button>
              <button
                type="button"
                className="bk-btn bk-btn--sm bk-btn--ghost"
                disabled={busy || pickedIds.length === 0}
                onClick={() => setPicked(makeCardSlots(slots))}
              >
                {t("desk.expedition.clear")}
              </button>
            </div>
          </div>
        </div>
      </section>

      <section className="xp-pickpool xp-line__pool" aria-label={t("desk.expedition.squadPoolAria")} data-card-drop="pick" data-pick-slot={-1}>
        <p className="bk-note">{t("desk.expedition.poolHint")}</p>
        <div className="xp-line__grid" data-no-light>
          {rows.map((r) => (
            <PickCard
              key={r.id}
              card={cards.get(r.id)!}
              zone="pool"
              from={-1}
              order={order.get(r.id) ?? 0}
              dim={left === 0}
              label={t("desk.expedition.cardAria", { name: r.face.name, hp: r.hp, power: r.power, has: order.has(r.id) ? t("desk.expedition.cardSlot", { id: order.get(r.id) ?? 0 }) : "" })}
              onClick={() => toggle(r.id)}
              onDetail={() => void openDetail(r.id)}
            />
          ))}
        </div>
      </section>

      <CardDragLayer root={rootRef} />
      {detailCard && (
        <CardDetail
          hud
          card={detailCard}
          userId={userId}
          onClose={() => setDetailCard(null)}
        />
      )}
    </div>
  )
}
