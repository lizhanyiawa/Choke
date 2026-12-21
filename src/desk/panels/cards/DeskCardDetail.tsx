import { getLocale } from "@/i18n/locale"
import { rarityName } from "@/i18n/rarity"
import { useState, type CSSProperties, type ReactNode } from "react"
import { createPortal } from "react-dom"
import { LuTrash2 } from "react-icons/lu"

import { playSfx } from "@/audio/sfx"
import { MARKET_ENABLED, MOD_SYSTEM_ENABLED } from "@choke/shared/feature-flags"
import { ModChipPanel } from "./ModChipPanel"
import { ElementGlyph, JobGlyph } from "@/card/CardFace"
import { GameCardFace } from "@/card/GameCardFace"
import { CardStatsBars } from "./CardStatsBars"
import { TRAITS } from "@choke/shared/content"
import { isTraitId } from "@choke/shared/traits"
import {
  ELEMENT_COLOR,
  ELEMENT_INK,
  CONSTELLATION_BONUS,
  ELEMENT_LABEL,
  JOB_LABEL,
  battlePower,
  formatNo,
} from "@/card/data"
import { FOIL_COST, FOIL_REROLL_COST, MARKET_MAX_PRICE } from "@/card/economy"
import { SHARDS_PER_DISMANTLE } from "@choke/shared/items"
import { skillById } from "@choke/shared/skills"
import { describeSkill } from "@choke/shared/skill-check"
import { RESONANCE_ATTRIBUTES, RESONANCE_ATTR_CAP, RESONANCE_TOTAL_CAP } from "@choke/shared/resonance"

import { lockHintOf } from "@/tutorial/unlocks"

import "@/desk/book-surface.css"
import { ConfirmBar } from "@/desk/shell/ConfirmBar"
import "./desk-card-detail.css"
import "@/desk/panels/cards/card-detail-fx.css"
import { HudIcon, type HudIconName } from "@/desk/hud/HudIcon"
import { RARITY_COLOR } from "@/desk/lib/rarity"
import "@/desk/hud/hud.css"
import "@/desk/hud/hud-compat.css"
import "@/desk/panels/cards/card-detail-hud.css"

import { useCardDetail, type CardDetailProps } from "./useCardDetail"
import { useT, translate } from "@/i18n/messages"

type DetailTab = "train" | "stars" | "skills" | "manage"

const DETAIL_TABS: readonly { id: DetailTab; label: string; icon: HudIconName }[] = [
  { id: "train", get label() {
    return translate(getLocale(), "desk.cards.tabTrain")
  }, icon: "level" },
  { id: "stars", get label() {
    return translate(getLocale(), "desk.cards.constellation")
  }, icon: "star" },
  { id: "skills", get label() {
    return translate(getLocale(), "desk.cards.skills")
  }, icon: "bolt" },
  { id: "manage", get label() {
    return translate(getLocale(), "desk.cards.tabManage")
  }, icon: "tag" },
]

/** 每个区块同一种小标题：图标 + 标题 + 一条延长线，右端可以挂一句说明或数字 */
function SectionHead({ icon, title, children }: { icon: HudIconName; title: string; children?: ReactNode }) {
  return (
    <div className="card-detail__sec">
      <span className="card-detail__sec-icon">
        <HudIcon name={icon} />
      </span>
      <h3>{title}</h3>
      {children != null && children !== false && <span className="card-detail__sec-aside">{children}</span>}
    </div>
  )
}

export function CardDetail(props: CardDetailProps & { hud?: boolean }) {
  const t = useT()
  const { userId, onChanged, hud = false, readOnly = false } = props
  const [tab, setTab] = useState<DetailTab>(readOnly ? "skills" : "train")
  const {
    progress, marketUnlocked, listingNote, dialogRef, face, loadFailures, close, hero, cap, conCap,
    need, maxed, canLevel, btCoins, ownShardCount, sameCardFuel, resonatedSources,
    availableMirrors, canAscend, expPct, expRoom, dismantleEssence, dismantleExp, bp, levelUp, allocateExp,
    doReroll, askList, confirmPending, current, busy, message, pending,
    listed, essence, expPool, expAllocInput, items, coins, rerollInfo, fuelLoadFailed,
    resonance, mirrorCards, mirrorPickerOpen, selectingSlot, price, isClosing, setPending,
    setExpAllocInput, retry, setMirrorPickerOpen, setSelectingSlot, setPrice,
  } = useCardDetail(props)
  const nextStarBp = battlePower({ ...face, constellation: current.constellation + 1 })

  return createPortal(
    <div
      className={`${hud ? "card-detail hud is-hud" : "card-detail"}${isClosing ? " is-closing" : ""}`}
      role="dialog"
      aria-modal="true"
      aria-label={current.name}
      ref={dialogRef}
      onClick={close}
    >
      <div className="card-detail__panel" data-light onClick={(event) => event.stopPropagation()}>

        <div className="card-detail__face">
          <GameCardFace card={face} />
        </div>

        <div
          className="card-detail__info"
          style={
            {
              "--rc": RARITY_COLOR[current.rarity],
              "--rc-ink": current.rarity === "Mythic" ? "#fff" : "#1c1216",
            } as CSSProperties
          }
        >
          <div className="card-detail__head">
            <h2 className="card-detail__name">{current.name}</h2>
            <div className="card-detail__tags">
              <span className="card-detail__tag card-detail__tag--rarity">
                <i style={{ "--c": RARITY_COLOR[current.rarity] } as CSSProperties} aria-hidden />
                {rarityName(current.rarity, getLocale())}
              </span>
              <span className="card-detail__tag card-detail__tag--job">
                <JobGlyph job={current.job} />
                {JOB_LABEL[current.job]}
              </span>
              {current.foil && (
                <span className="card-detail__tag card-detail__tag--foil">
                  <HudIcon name="sparkle" aria-hidden />
                  {t("desk.cards.foilLabel")}
                </span>
              )}
              {current.uuid && (
                <button
                  type="button"
                  className="bk-btn bk-btn--sm"
                  style={{ marginLeft: "auto" }}
                  onClick={() => {
                    window.location.assign(`/cards/${current.uuid}`)
                  }}
                >
                  {t("desk.cards.fullDetail2")}
                </button>
              )}
            </div>
          </div>

          <div className="card-detail__scroll">
            {isTraitId(face.trait) && (
              <div className="card-detail__trait">
                <div className="card-detail__trait-head">
                  <b>{TRAITS[face.trait].name}</b>
                  {face.traitVerified && <span className="card-detail__verified">{t("desk.cards.ownerClaimed")}</span>}
                </div>
                <p>{TRAITS[face.trait].effect}</p>
              </div>
            )}

            <div className="card-detail__stats">
              <div className="bk-stat card-detail__stat">
                <span>
                  <HudIcon name="swords" />
                  {t("desk.cards.statPower")}
                </span>
                <b key={bp}>{bp.toLocaleString("en-US")}</b>
              </div>
              {readOnly ? (
                <div className="bk-stat card-detail__stat">
                  <span>
                    <HudIcon name="codex" />
                    {t("desk.cards.codexNo")}
                  </span>
                  <b>{formatNo(current.no, current.total).replace("/", " / ")}</b>
                </div>
              ) : (
                <>
                  <div className="bk-stat card-detail__stat">
                    <span>
                      <HudIcon name="level" />
                      {t("desk.cards.sortLevel")}
                    </span>
                    <b key={current.level}>
                      Lv.{current.level}
                      <small> / {cap}</small>
                    </b>
                  </div>
                  <div className="bk-stat card-detail__stat">
                    <span>
                      <HudIcon name="star" />
                      {t("desk.cards.constellation")}
                    </span>
                    <b key={current.constellation}>
                      {current.constellation}
                      <small> / {conCap}</small>
                    </b>
                    <em className="card-detail__pips" aria-hidden>
                      {Array.from({ length: conCap }, (_, i) => (
                        <i key={i} className={i < current.constellation ? "is-on" : undefined} />
                      ))}
                    </em>
                  </div>
                </>
              )}
            </div>

            <CardStatsBars face={face} chips={current.chips ?? []} compact />

            {!readOnly && (
              <div className="card-detail__tabs" role="tablist" aria-label={t("desk.cards.tabsAria3")}>
                {DETAIL_TABS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    className="card-detail__tab"
                    aria-selected={tab === item.id}
                    onClick={() => {
                      if (tab === item.id) return
                      playSfx("tick")
                      setTab(item.id)
                    }}
                  >
                    <HudIcon name={item.icon} />
                    <span>{item.label}</span>
                    {item.id === "skills" && rerollInfo?.selectReady && (
                      <HudIcon name="star" className="card-detail__tab-star" aria-label={t("desk.cards.pickSkillAria")} />
                    )}
                  </button>
                ))}
              </div>
            )}

            <div className="card-detail__body" key={readOnly ? "codex" : tab}>
            {message && (
              <p
                className={`card-detail__message ${message.error ? "is-error" : ""}`}
                role={message.error ? "alert" : "status"}
              >
                <HudIcon name={message.error ? "warn" : "check"} />
                {message.text}
              </p>
            )}

            {loadFailures.length > 0 && (
              <p className="card-detail__load-error" role="alert">
                <span>{t("desk.cards.loadFailures", { join: loadFailures.join("、") })}</span>
                <button
                  type="button"
                  className="bk-btn bk-btn--sm"
                  onClick={retry}
                >
                  {t("desk.cards.retry")}
                </button>
              </p>
            )}

            {!readOnly && tab === "train" && (
              <>
                <section className="card-detail__group card-detail__level">
                  <SectionHead icon="level" title={t("desk.cards.sortLevel")}>
                    {maxed ? (
                      t("desk.cards.maxLevel")
                    ) : (
                      <>
                        EXP <b className="bk-num">{current.exp.toLocaleString("en-US")}</b> /{" "}
                        {need.toLocaleString("en-US")}
                      </>
                    )}
                  </SectionHead>
                  <div className="bk-bar card-detail__exp" style={{ "--p": expPct } as CSSProperties}>
                    <i />
                  </div>
                  {canLevel ? (
                    <div className="card-detail__actions">
                      <button
                        type="button"
                        className="bk-btn bk-btn--main"
                        data-tutorial-id="card-detail-upgrade"
                        onClick={() => void levelUp()}
                        disabled={busy !== null}
                      >
                        {busy === "level"
                          ? t("desk.cards.breakingThrough")
                          : btCoins > 0
                            ? t("desk.cards.breakthroughUpgrade", { btCoins })
                            : t("desk.cards.levelUpTo", { level: current.level + 1, need })}
                      </button>
                    </div>
                  ) : (
                    <p className="bk-note">
                      {maxed
                        ? t("desk.cards.atLevelCap", { cap })
                        : t("desk.cards.expShort", { toLocaleString: Math.max(0, need - current.exp).toLocaleString("en-US"), level: current.level + 1 })}
                    </p>
                  )}
                </section>

                <section className="card-detail__group">
                  <SectionHead icon="orb" title={t("desk.cards.expPool")}>
                    {t("desk.cards.expPoolHint")}
                  </SectionHead>
                  <div className="card-detail__pool">
                    <b className="bk-num card-detail__pool-num">
                      {expPool != null ? expPool.toLocaleString("en-US") : "—"}
                      <small>EXP</small>
                    </b>
                    {!maxed && expRoom > 0 && (expPool ?? 0) > 0 && !listed && (
                      <div className="card-detail__actions">
                        {!canLevel && (
                          <button
                            type="button"
                            className="bk-btn bk-btn--sm bk-btn--main"
                            data-tutorial-id="card-detail-pool-alloc"
                            disabled={busy !== null}
                            onClick={() =>
                              void allocateExp(Math.min(expPool ?? 0, Math.max(1, need - current.exp)))
                            }
                          >
                            {busy === "exp-pool"
                              ? t("desk.cards.allocating2")
                              : t("desk.cards.fillNextLevel", { toLocaleString: Math.min(expPool ?? 0, Math.max(1, need - current.exp)).toLocaleString("en-US") })}
                          </button>
                        )}
                        <button
                          type="button"
                          className="bk-btn bk-btn--sm"
                          disabled={busy !== null}
                          onClick={() => setPending({ kind: "exp", amount: Math.min(expPool ?? 0, expRoom) })}
                        >
                          {expPool! >= expRoom
                            ? t("desk.cards.fillMaxLevel", { toLocaleString: expRoom.toLocaleString("en-US") })
                            : t("desk.cards.useAll", { toLocaleString: (expPool ?? 0).toLocaleString("en-US") })}
                        </button>
                        <div className="card-detail__market-row">
                          <input
                            className="bk-input bk-num"
                            type="number"
                            min={1}
                            max={Math.min(expPool ?? 0, expRoom)}
                            placeholder={t("desk.cards.customPlaceholder")}
                            value={expAllocInput}
                            onChange={(event) => setExpAllocInput(event.target.value)}
                            aria-label={t("desk.cards.customAria")}
                          />
                          <button
                            type="button"
                            className="bk-btn bk-btn--sm"
                            disabled={busy !== null || !expAllocInput.trim()}
                            onClick={() => void allocateExp(Number(expAllocInput))}
                          >
                            {t("desk.cards.allocate")}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                  {pending?.kind === "exp" && (
                    <ConfirmBar
                      busy={busy !== null}
                      confirmLabel={t("desk.cards.confirmAllocate")}
                      message={t("desk.cards.allocateMsg", { toLocaleString: pending.amount.toLocaleString("en-US"), name: current.name, toLocaleString2: (expPool ?? 0).toLocaleString("en-US"), toLocaleString3: Math.max(0, (expPool ?? 0) - pending.amount).toLocaleString("en-US") })}
                      onCancel={() => setPending(null)}
                      onConfirm={confirmPending}
                    />
                  )}
                </section>

                <section className="card-detail__group">
                  <SectionHead icon="sparkle" title={t("desk.cards.foil")}>
                    {current.foil ? t("desk.cards.rerollFoilDesc") : t("desk.cards.applyFoilDesc")}
                  </SectionHead>
                  <div className="card-detail__pool">
                    <span className="card-detail__wallet">
                      <HudIcon name="essence" />
                      <span>{t("desk.cards.essence")}</span>
                      <b className="bk-num">{essence ?? "—"}</b>
                      <em>{t("desk.cards.foilNeeded", { foil: current.foil ? FOIL_REROLL_COST : FOIL_COST })}</em>
                    </span>
                    <button
                      type="button"
                      className="bk-btn"
                      onClick={() => setPending({ kind: current.foil ? "reroll" : "foil" })}
                      disabled={busy !== null || (essence ?? 0) < (current.foil ? FOIL_REROLL_COST : FOIL_COST)}
                    >
                      <HudIcon name="sparkle" />
                      {current.foil ? t("desk.cards.rerollFoilBtn", { FOIL_REROLL_COST }) : t("desk.cards.applyFoil", { FOIL_COST })}
                    </button>
                  </div>
                  {!current.foil && (
                    <p className="bk-note">{t("desk.cards.essenceNote")}</p>
                  )}
                  {pending?.kind === "reroll" && (
                    <ConfirmBar
                      busy={busy !== null}
                      confirmLabel={t("desk.cards.confirmReroll")}
                      message={t("desk.cards.rerollFoilMsg", { FOIL_REROLL_COST, toLocaleString: (essence ?? 0).toLocaleString("en-US"), toLocaleString2: Math.max(0, (essence ?? 0) - FOIL_REROLL_COST).toLocaleString("en-US"), name: current.name })}
                      onCancel={() => setPending(null)}
                      onConfirm={confirmPending}
                    />
                  )}
                  {pending?.kind === "foil" && (
                    <ConfirmBar
                      busy={busy !== null}
                      confirmLabel={t("desk.cards.confirmFoil")}
                      message={t("desk.cards.foilMsg", { FOIL_COST, toLocaleString: (essence ?? 0).toLocaleString("en-US"), toLocaleString2: Math.max(0, (essence ?? 0) - FOIL_COST).toLocaleString("en-US"), name: current.name })}
                      onCancel={() => setPending(null)}
                      onConfirm={confirmPending}
                    />
                  )}
                </section>
                {MOD_SYSTEM_ENABLED && userId && (
                  <section className="card-detail__group">
                    <SectionHead icon="sparkle" title={t("desk.cards.modChips")} />
                    <ModChipPanel
                      userId={userId}
                      userCardId={current.userCardId}
                      onChanged={() => {
                        retry()
                        onChanged?.()
                      }}
                    />
                  </section>
                )}
              </>
            )}

            {!readOnly && tab === "stars" && (
              <>
                <section className="card-detail__group">
                  <SectionHead icon="star" title={t("desk.cards.constellation")}>
                    <b className="bk-num">{current.constellation}</b> / {conCap}
                  </SectionHead>
                  <ol className="card-detail__stars" aria-label={t("desk.cards.constellationAria", { constellation: current.constellation, conCap })}>
                    {Array.from({ length: conCap }, (_, i) => (
                      <li
                        key={i}
                        className={
                          i < current.constellation ? "is-on" : i === current.constellation ? "is-next" : undefined
                        }
                      >
                        <HudIcon name="star" />
                      </li>
                    ))}
                  </ol>
                  {current.constellation >= conCap ? (
                    <p className="bk-note">{t("desk.cards.constellationMax")}</p>
                  ) : (
                    <>
                      <div className="card-detail__preview">
                        <span>{t("desk.cards.toConstellation", { constellation: current.constellation + 1 })}</span>
                        <b className="bk-num">{bp.toLocaleString("en-US")}</b>
                        <HudIcon name="arrow-right" />
                        <b className="bk-num is-up">{nextStarBp.toLocaleString("en-US")}</b>
                        {!hero && <em>{t("desk.cards.powerPerCon", { round: Math.round(CONSTELLATION_BONUS[current.rarity] * 100) })}</em>}
                      </div>
                      {hero && (
                        <p className="bk-note">
                          {t("desk.cards.mirrorNote")}
                        </p>
                      )}
                    </>
                  )}
                  {current.constellation < conCap && (
                    <div className="card-detail__actions">
                      <button
                        type="button"
                        className="bk-btn bk-btn--main"
                        onClick={() => {
                          if (hero) setMirrorPickerOpen((open) => !open)
                          else setPending({ kind: "ascend" })
                        }}
                        disabled={!canAscend || busy !== null}
                      >
                        <HudIcon name="star" />
                        {busy === "ascend"
                          ? t("desk.cards.ascending2")
                          : hero && mirrorPickerOpen
                            ? t("desk.cards.hideMirrors")
                            : t("desk.cards.raiseCon", { constellation: current.constellation, constellation2: current.constellation + 1 })}
                      </button>
                      <span className="card-detail__fuel">
                        {hero
                          ? t("desk.cards.mirrorsAvailable", { length: availableMirrors.length })
                          : fuelLoadFailed
                            ? t("desk.cards.sameNameFail")
                            : t("desk.cards.consumeSameName", { sameCardFuel })}
                      </span>
                    </div>
                  )}
                  {hero && mirrorPickerOpen && current.constellation < conCap && (
                    <div className="card-detail__mirror-picker">
                      <div className="card-detail__resonance-head">
                        <span>{t("desk.cards.pickMirror2")}</span>
                      </div>
                      {mirrorCards.length === 0 ? (
                        <p className="card-detail__resonance-empty">{t("desk.cards.noMirrors")}</p>
                      ) : (
                        <div className="card-detail__mirror-list">
                          {mirrorCards.map((m) => {
                            const alreadyUsed = resonatedSources.has(m.id)
                            return (
                              <button
                                key={m.userCardId}
                                type="button"
                                className="bk-btn bk-btn--sm"
                                disabled={alreadyUsed || busy !== null}
                                title={alreadyUsed ? t("desk.cards.alreadyResonated") : t("desk.cards.consumeToRaise", { name: m.name })}
                                onClick={() => setPending({ kind: "ascend", material: m })}
                              >
                                {m.name} · {rarityName(m.rarity, getLocale())} Lv.{m.level}
                                {alreadyUsed ? t("desk.cards.resonatedTag") : ""}
                              </button>
                            )
                          })}
                        </div>
                      )}
                    </div>
                  )}
                  {pending?.kind === "ascend" && (
                    <ConfirmBar
                      busy={busy !== null}
                      confirmLabel={t("desk.cards.confirmRaiseCon")}
                      message={
                        pending.material
                          ? t("desk.cards.raiseConMirrorMsg", { name: pending.material.name, level: pending.material.level, name2: current.name, constellation: current.constellation, constellation2: current.constellation + 1 })
                          : t("desk.cards.raiseConSameMsg", { sameCardFuel, name: current.name, constellation: current.constellation, constellation2: current.constellation + 1 })
                      }
                      onCancel={() => setPending(null)}
                      onConfirm={confirmPending}
                    />
                  )}
                </section>

                {hero && resonance && (
                  <section className="card-detail__group card-detail__resonance">
                    <SectionHead icon="link" title={t("desk.cards.heroResonance")}>
                      <b className="bk-num">{resonance.summary.totalSlots}</b> / {RESONANCE_TOTAL_CAP}
                    </SectionHead>
                    <div className="card-detail__resonance-grid">
                      {RESONANCE_ATTRIBUTES.map((attr) => {
                        const bp = resonance.summary.totalBpByAttr[attr]
                        const cnt = resonance.summary.countsByAttr[attr]
                        return (
                          <div key={attr} className="card-detail__resonance-stat">
                            <span>{attr}</span>
                            <b className="bk-num">+{(bp / 100).toFixed(1)}%</b>
                            <em>
                              {cnt}/{RESONANCE_ATTR_CAP}
                            </em>
                          </div>
                        )
                      })}
                    </div>
                    {resonance.records.length > 0 ? (
                      <ul className="card-detail__resonance-list">
                        {resonance.records.map((rec) => (
                          <li key={rec.slot}>
                            <span>#{rec.slot}</span>
                            <b>{rec.sourceCardId}</b>
                            <em className="bk-num">
                              +{(rec.valueBp / 100).toFixed(1)}% {rec.attribute}
                            </em>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="card-detail__resonance-empty">
                        {t("desk.cards.noResonance2")}
                      </p>
                    )}
                  </section>
                )}
              </>
            )}

            {(readOnly || tab === "skills") && (
              <section className="card-detail__group card-detail__skills" data-tutorial-id="card-detail-skills">
                <SectionHead icon="bolt" title={t("desk.cards.skills")}>
                  {!readOnly && !hero && rerollInfo && (
                    <span className="card-detail__reroll-pity">
                      {rerollInfo.selectReady ? (
                        <>
                          <HudIcon name="star" aria-hidden />
                          {t("desk.cards.pickReady", { pityInterval: rerollInfo.pityInterval })}
                        </>
                      ) : (
                        t("desk.cards.rerollPity", { skillRerollCount: rerollInfo.skillRerollCount, pityInterval: rerollInfo.pityInterval - 1 })
                      )}
                      {t("desk.cards.rerollCost", { shards: rerollInfo.cost.shards, rarity: rarityName(current.rarity, getLocale()), coins: rerollInfo.cost.coins })}
                    </span>
                  )}
                </SectionHead>
                {!readOnly && !hero && (
                  <div className="card-detail__wallet">
                    <HudIcon name="gem" />
                    <span>{t("desk.cards.shardLabel", { rarity: rarityName(current.rarity, getLocale()) })}</span>
                    <b className="bk-num">{items ? ownShardCount : "—"}</b>
                    <em>{t("desk.cards.shardsHint")}</em>
                  </div>
                )}
                {face.skills.map((skill, i) => {
                  const def = skillById(skill.id)
                  const descText = def ? describeSkill(def) : ""
                  const canReroll = !readOnly && !hero && rerollInfo && rerollInfo.candidates.length > 0
                  const isPicking = selectingSlot === i && rerollInfo?.selectReady
                  return (
                    <div
                      className="card-detail__skill"
                      key={`${skill.id}-${i}`}
                      style={
                        {
                          "--el": ELEMENT_COLOR[skill.element],
                          "--el-ink": ELEMENT_INK[skill.element],
                        } as CSSProperties
                      }
                    >
                      <div className="card-detail__skill-head">
                        <span className="card-detail__element" title={t("desk.cards.elementSuffix", { v: ELEMENT_LABEL[skill.element] })}>
                          <ElementGlyph element={skill.element} />
                        </span>
                        <b>{skill.name}</b>
                        <span className="card-detail__cost">
                          {ELEMENT_LABEL[skill.element]} · {skill.passive ? t("desk.cards.passive") : t("desk.cards.activeAp2", { ap: skill.ap })}
                        </span>
                        {canReroll && (
                          <button
                            type="button"
                            className={`bk-btn bk-btn--sm ${rerollInfo.selectReady ? "bk-btn--main" : "bk-btn--ghost"}`}
                            disabled={busy !== null || listed}
                            title={listed ? t("desk.cards.listedNoReroll") : undefined}
                            onClick={() => {
                              if (rerollInfo.selectReady) {
                                setSelectingSlot(isPicking ? null : i)
                              } else {
                                void doReroll(i)
                              }
                            }}
                          >
                            {busy === `reroll-${i}`
                              ? t("desk.cards.rerolling2")
                              : rerollInfo.selectReady
                                ? isPicking
                                  ? t("desk.cards.hidePicker")
                                  : t("desk.cards.pickReplacement")
                                : t("desk.cards.reroll")}
                          </button>
                        )}
                      </div>
                      {descText && <p className="card-detail__skill-desc">{descText}</p>}
                      {isPicking && rerollInfo && (
                        <div className="card-detail__reroll-pool">
                          {rerollInfo.candidates.map((cand) => (
                            <button
                              key={cand.id}
                              type="button"
                              className="card-detail__reroll-opt"
                              style={
                                {
                                  "--el": ELEMENT_COLOR[cand.element],
                                  "--el-ink": ELEMENT_INK[cand.element],
                                } as CSSProperties
                              }
                              disabled={busy !== null}
                              onClick={() => void doReroll(i, cand.id)}
                            >
                              <div className="card-detail__reroll-opt-top">
                                <span className="card-detail__element" title={t("desk.cards.elementSuffix", { v: ELEMENT_LABEL[cand.element] })}>
                                  <ElementGlyph element={cand.element} />
                                </span>
                                <b>{cand.name}</b>
                                <span className="card-detail__cost">
                                  {ELEMENT_LABEL[cand.element]} · {cand.passive ? t("desk.cards.passive") : t("desk.cards.activeAp2", { ap: cand.ap })}
                                </span>
                              </div>
                              {cand.desc && <p>{cand.desc}</p>}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )
                })}
                {!readOnly && (hero || listed) && (
                  <p className="bk-note">
                    {hero ? t("desk.cards.heroNoReroll") : t("desk.cards.listedNoRerollHint2")}
                  </p>
                )}
              </section>
            )}

            {MARKET_ENABLED && !readOnly && tab === "manage" && !hero && (
              <>
                <section className="card-detail__group card-detail__market">
                  <SectionHead icon="market" title={t("desk.cards.listOnMarket")}>
                    <HudIcon name="coin" />
                    <b className="bk-num">{coins != null ? coins.toLocaleString("en-US") : "—"}</b> {t("desk.cards.coins")}
                  </SectionHead>
                  {marketUnlocked ? (
                    <>
                      <div className="card-detail__market-row">
                        <input
                          className="bk-input bk-num"
                          type="number"
                          min={1}
                          max={MARKET_MAX_PRICE}
                          value={price}
                          onChange={(event) => setPrice(event.target.value)}
                          aria-label={t("desk.cards.listPriceAria")}
                        />
                        <span>{t("desk.cards.coins")}</span>
                        <button
                          type="button"
                          className="bk-btn"
                          onClick={askList}
                          disabled={busy !== null || listed}
                        >
                          {busy === "list" ? t("desk.cards.listing") : listed ? t("desk.cards.listed") : t("desk.cards.listOnMarket")}
                        </button>
                      </div>
                      {pending?.kind === "list" && (
                        <ConfirmBar
                          busy={busy !== null}
                          confirmLabel={t("desk.cards.confirmList")}
                          message={t("desk.cards.listMsg", { toLocaleString: pending.value.toLocaleString("en-US"), name: current.name })}
                          onCancel={() => setPending(null)}
                          onConfirm={confirmPending}
                        />
                      )}
                      <p className="bk-note">{listingNote}</p>
                    </>
                  ) : (
                    <p className="bk-note">{t("desk.cards.marketLocked", { progress: lockHintOf("market", progress) })}</p>
                  )}
                </section>

                <section className="card-detail__group card-detail__dispose">
                  <SectionHead icon="trash" title={t("desk.cards.verbDismantle")} />
                  <div className="card-detail__actions">
                    <button
                      type="button"
                      className="bk-btn bk-btn--danger"
                      onClick={() => setPending({ kind: "dismantle" })}
                      disabled={busy !== null || listed}
                      title={listed ? t("desk.cards.listedNoDismantle") : undefined}
                    >
                      <LuTrash2 size={14} aria-hidden />
                      {busy === "dismantle" ? t("desk.cards.dismantling") : t("desk.cards.dismantleBtn2", { SHARDS_PER_DISMANTLE, rarity: rarityName(current.rarity, getLocale()) })}
                    </button>
                  </div>
                  {pending?.kind === "dismantle" && (
                    <ConfirmBar
                      danger
                      busy={busy !== null}
                      confirmLabel={t("desk.cards.confirmDismantle")}
                      message={t("desk.cards.dismantleConfirmMsg", { name: current.name, SHARDS_PER_DISMANTLE, rarity: rarityName(current.rarity, getLocale()), dismantleExp: dismantleExp > 0 ? t("desk.cards.dismantleExpPart", { toLocaleString: dismantleExp.toLocaleString("en-US") }) : "", dismantleEssence: dismantleEssence > 0 ? t("desk.cards.dismantleEssencePart", { dismantleEssence }) : "" })}
                      onCancel={() => setPending(null)}
                      onConfirm={confirmPending}
                    />
                  )}
                  <p className="bk-note">
                    {t("desk.cards.dismantleNote2", { SHARDS_PER_DISMANTLE, rarity: rarityName(current.rarity, getLocale()) })}
                  </p>
                </section>
              </>
            )}

            {(readOnly || tab === "manage") && (
              <section className="card-detail__group card-detail__profile">
                <SectionHead icon="user" title={t("desk.cards.osuProfile")} />
                <dl className="card-detail__meta">
                  {current.country && (
                    <div>
                      <dt>{t("desk.cards.countryRegion2")}</dt>
                      <dd>{current.country}</dd>
                    </div>
                  )}
                  {current.globalRank != null && (
                    <div>
                      <dt>{t("desk.cards.globalRank")}</dt>
                      <dd className="bk-num">#{current.globalRank.toLocaleString("en-US")}</dd>
                    </div>
                  )}
                  {current.pp != null && (
                    <div>
                      <dt>{t("desk.cards.performance")}</dt>
                      <dd className="bk-num">{Math.round(Number(current.pp)).toLocaleString("en-US")} pp</dd>
                    </div>
                  )}
                </dl>
                {current.profileUrl && (
                  <a
                    className="bk-btn bk-btn--ghost card-detail__link"
                    href={current.profileUrl}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {t("desk.cards.viewOsuProfile")}
                    <HudIcon name="external" />
                  </a>
                )}
                {(readOnly || hero) && (
                <p className="bk-note">
                  {readOnly
                    ? t("desk.cards.codexDataNote")
                    : t("desk.cards.heroBoundNote")}
                </p>
                )}
              </section>
            )}
          </div>
          </div>
          {/* 关闭键挂在信息面板里：图鉴的面板矮、上下居中时也贴在面板右上角。
              放在最后，不打乱面板子元素的入场顺序 */}
          <button
            type="button"
            className={hud ? "card-detail__close hud-icon-btn" : "card-detail__close"}
            onClick={close}
            aria-label={t("desk.cards.close")}
          >
            {hud ? <HudIcon name="close" /> : "×"}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
