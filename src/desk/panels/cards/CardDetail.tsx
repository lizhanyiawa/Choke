import { getLocale } from "@/i18n/locale"
import { rarityName } from "@/i18n/rarity"
import { useState, type CSSProperties } from "react"
import { createPortal } from "react-dom"
import { LuTrash2 } from "react-icons/lu"

import { playSfx } from "@/audio/sfx"
import { CardStatsBars } from "./CardStatsBars"
import { MARKET_ENABLED, MOD_SYSTEM_ENABLED } from "@choke/shared/feature-flags"
import { ModChipPanel } from "./ModChipPanel"
import { GameCardFace } from "@/card/GameCardFace"
import { ELEMENT_COLOR, ELEMENT_LABEL, JOB_LABEL, formatNo } from "@/card/data"
import { FOIL_COST, FOIL_REROLL_COST, MARKET_MAX_PRICE } from "@/card/economy"
import { SHARDS_PER_DISMANTLE } from "@choke/shared/items"
import { skillById } from "@choke/shared/skills"
import { describeSkill } from "@choke/shared/skill-check"
import { TRAITS } from "@choke/shared/content"
import { isTraitId } from "@choke/shared/traits"
import { RESONANCE_ATTRIBUTES, RESONANCE_ATTR_CAP, RESONANCE_TOTAL_CAP } from "@choke/shared/resonance"

import { lockHintOf } from "@/tutorial/unlocks"

import "@/ui/book.css"
import { ConfirmBar } from "@/desk/shell/ConfirmBar"
import "@/desk/panels/cards/card-detail.css"
import "@/desk/panels/cards/card-detail-fx.css"

import { useCardDetail, type CardDetailProps } from "./useCardDetail"
import { useT } from "@/i18n/messages"

export function CardDetail(props: CardDetailProps) {
  const t = useT()
  const { userId, onChanged, readOnly = false } = props
  const [tab, setTab] = useState<"train" | "skills" | "manage">(readOnly ? "skills" : "train")
  const {
    progress, marketUnlocked, listingNote, dialogRef, face, loadFailures, close, handleBackdropClick, hero, cap, conCap,
    need, maxed, canLevel, btCoins, ownShardCount, sameCardFuel, resonatedSources,
    availableMirrors, canAscend, expPct, expRoom, dismantleEssence, dismantleExp, bp, levelUp, allocateExp,
    doReroll, enhance, reroll, askList, confirmPending, current, busy, message,
    pending, listed, essence, expPool, expAllocInput, items, coins, rerollInfo, fuelLoadFailed,
    resonance, mirrorCards, mirrorPickerOpen, selectingSlot, price, isClosing, setPending,
    setExpAllocInput, retry, setMirrorPickerOpen, setSelectingSlot, setPrice,
  } = useCardDetail(props)

  return createPortal(
    <div
      className={`card-detail${isClosing ? " is-closing" : ""}`}
      role="dialog"
      aria-modal="true"
      aria-label={current.name}
      ref={dialogRef}
      onClick={handleBackdropClick}
    >
      <div className="card-detail__panel" data-light onClick={(event) => event.stopPropagation()}>
        <button type="button" className="card-detail__close" onClick={close} aria-label={t("desk.cards.close")}>
          ×
        </button>

        <div className="card-detail__face">
          <GameCardFace card={face} />
        </div>

        <div className="card-detail__info">
          <div className="card-detail__eyebrow">
            {rarityName(current.rarity, getLocale())} · {JOB_LABEL[current.job]}
            {current.foil ? " · ✦ FLASH" : ""}
            {current.uuid && (
              <button
                type="button"
                className="bk-btn bk-btn--sm"
                style={{ marginLeft: "auto" }}
                onClick={() => {
                  window.open(`/cards/${current.uuid}`, "_blank", "noopener,noreferrer")
                }}
              >
                {t("desk.cards.fullDetail")}
              </button>
            )}
          </div>
          <h2 className="card-detail__name">{current.name}</h2>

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
            {readOnly ? (
              <>
                <div className="bk-stat">
                  <span>{t("desk.cards.statRarity")}</span>
                  <b>{rarityName(current.rarity, getLocale())}</b>
                </div>
                <div className="bk-stat">
                  <span>{t("desk.cards.statPower")}</span>
                  <b>{bp.toLocaleString("en-US")}</b>
                </div>
                <div className="bk-stat">
                  <span>{t("desk.cards.codexNo")}</span>
                  <b>{formatNo(current.no, current.total).replace("/", " / ")}</b>
                </div>
              </>
            ) : (
              <>
                <div className="bk-stat">
                  <span>{t("desk.cards.sortLevel")}</span>
                  <b>
                    Lv.{current.level} / {cap}
                  </b>
                </div>
                <div className="bk-stat">
                  <span>{t("desk.cards.constellation")}</span>
                  <b>
                    {current.constellation} / {conCap}
                  </b>
                </div>
                <div className="bk-stat">
                  <span>{t("desk.cards.statPower")}</span>
                  <b>{bp.toLocaleString("en-US")}</b>
                </div>
              </>
            )}
          </div>

          <CardStatsBars face={face} chips={current.chips ?? []} compact />

          {!readOnly && (
            <div className="card-detail__tabs" role="tablist" aria-label={t("desk.cards.actionTabsAria")}>
              <button
                type="button"
                role="tab"
                className="card-detail__tab"
                aria-selected={tab === "train"}
                onClick={() => {
                  playSfx("tick")
                  setTab("train")
                }}
              >
                {t("desk.cards.tabUpgrade")}
                <small>
                  Lv.{current.level}/{cap}
                </small>
              </button>
              <button
                type="button"
                role="tab"
                className="card-detail__tab"
                aria-selected={tab === "skills"}
                onClick={() => {
                  playSfx("tick")
                  setTab("skills")
                }}
              >
                {t("desk.cards.tabSkills", { selectReady: rerollInfo?.selectReady ? " ★" : "" })}
                <small>{t("desk.cards.skillCount", { length: face.skills.length })}</small>
              </button>
              <button
                type="button"
                role="tab"
                className="card-detail__tab"
                aria-selected={tab === "manage"}
                onClick={() => {
                  playSfx("tick")
                  setTab("manage")
                }}
              >
                {t("desk.cards.tabTradeDispose")}
              </button>
            </div>
          )}

          {message && (
            <p
              className={`card-detail__message ${message.error ? "is-error" : ""}`}
              role={message.error ? "alert" : "status"}
            >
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
            <div className="bk-box card-detail__level">
              <div className="card-detail__level-head">
                <span>{maxed ? "MAX LEVEL" : `EXP ${current.exp} / ${need}`}</span>
                <em>{maxed ? t("desk.cards.maxLevel") : `${Math.round(expPct)}%`}</em>
              </div>
              <div className="bk-bar card-detail__exp" style={{ "--p": expPct } as CSSProperties}>
                <i />
              </div>
              <div className="card-detail__actions">
                {canLevel && (
                  <button
                    type="button"
                    className="bk-btn bk-btn--main"
                    data-tutorial-id="card-detail-upgrade"
                    onClick={() => void levelUp()}
                    disabled={busy !== null}
                  >
                    {busy === "level"
                      ? btCoins > 0
                        ? t("desk.cards.breakingThrough")
                        : t("desk.cards.levelingUp")
                      : btCoins > 0
                        ? t("desk.cards.breakthroughCost", { btCoins })
                        : t("desk.cards.levelUpCost", { need })}
                  </button>
                )}
                <button
                  type="button"
                  className="bk-btn"
                  onClick={() => {
                    if (hero) setMirrorPickerOpen((open) => !open)
                    else setPending({ kind: "ascend" })
                  }}
                  disabled={!canAscend || busy !== null}
                  title={
                    hero
                      ? availableMirrors.length > 0
                        ? t("desk.cards.pickMirror", { length: availableMirrors.length })
                        : t("desk.cards.noMirrorAvailable")
                      : fuelLoadFailed
                        ? t("desk.cards.fuelLoadFail")
                        : sameCardFuel > 0
                          ? t("desk.cards.consumeSameCard", { sameCardFuel })
                          : t("desk.cards.noSameCard")
                  }
                >
                  {busy === "ascend" ? t("desk.cards.ascending2") : t("desk.cards.ascendLabel", { constellation: current.constellation, conCap })}
                </button>
              </div>
              <div className="card-detail__wallet">
                <span>{t("desk.cards.expPool")}</span>
                <b className="bk-num">{expPool != null ? expPool.toLocaleString("en-US") : "—"}</b>
                <em>{t("desk.cards.expPoolDesc")}</em>
              </div>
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
                        ? t("desk.cards.allocating")
                        : t("desk.cards.fillNextLevel", { toLocaleString: Math.min(expPool ?? 0, Math.max(1, need - current.exp)).toLocaleString("en-US") })}
                    </button>
                  )}
                  <button
                    type="button"
                    className="bk-btn bk-btn--sm"
                    disabled={busy !== null}
                    onClick={() => void allocateExp(Math.min(expPool ?? 0, expRoom))}
                  >
                    {expPool! >= expRoom
                      ? t("desk.cards.fillMaxLevel", { toLocaleString: expRoom.toLocaleString("en-US") })
                      : t("desk.cards.putAllIn", { toLocaleString: (expPool ?? 0).toLocaleString("en-US") })}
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
                      aria-label={t("desk.cards.customExpAria")}
                    />
                    <button
                      type="button"
                      className="bk-btn bk-btn--sm"
                      disabled={busy !== null || !expAllocInput.trim()}
                      onClick={() => void allocateExp(Number(expAllocInput))}
                    >
                      {t("desk.cards.assign")}
                    </button>
                  </div>
                </div>
              )}
              {!hero && (
                <div className="card-detail__wallet">
                  <span>{t("desk.cards.shardLabel", { rarity: rarityName(current.rarity, getLocale()) })}</span>
                  <b className="bk-num">{items ? ownShardCount : "—"}</b>
                  <em>{t("desk.cards.shardsUse")}</em>
                </div>
              )}
              <div className="card-detail__wallet">
                <span>{t("desk.cards.essence")}</span>
                <b className="bk-num">{essence ?? "—"}</b>
                <em>{t("desk.cards.foilEssenceDesc")}</em>
              </div>
              <div className="card-detail__actions">
                <button
                  type="button"
                  className="bk-btn"
                  onClick={() => void (current.foil ? reroll() : enhance())}
                  disabled={busy !== null || (essence ?? 0) < (current.foil ? FOIL_REROLL_COST : FOIL_COST)}
                >
                  {current.foil ? t("desk.cards.rerollFoil", { FOIL_REROLL_COST }) : t("desk.cards.applyFoil", { FOIL_COST })}
                </button>
              </div>
              {hero && resonance && (
                <div className="card-detail__resonance">
                  <div className="card-detail__resonance-head">
                    <span>{t("desk.cards.heroResonance")}</span>
                    <b className="bk-num">
                      {resonance.summary.totalSlots}/{RESONANCE_TOTAL_CAP}
                    </b>
                  </div>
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
                      {t("desk.cards.noResonance")}
                    </p>
                  )}
                </div>
              )}
              {hero && mirrorPickerOpen && current.constellation < conCap && (
                <div className="card-detail__mirror-picker">
                  <div className="card-detail__resonance-head">
                    <span>{t("desk.cards.pickMirrorToConsume")}</span>
                    <button
                      type="button"
                      className="bk-btn bk-btn--sm"
                      onClick={() => setMirrorPickerOpen(false)}
                    >
                      {t("desk.cards.collapse")}
                    </button>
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
                            title={alreadyUsed ? t("desk.cards.mirrorUsed") : t("desk.cards.consumeToAscend", { name: m.name })}
                            onClick={() => setPending({ kind: "ascend", material: m })}
                          >
                            {m.name} · {rarityName(m.rarity, getLocale())} Lv.{m.level}
                            {alreadyUsed ? t("desk.cards.resonated") : ""}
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
                  confirmLabel={t("desk.cards.confirmAscend")}
                  message={
                    pending.material
                      ? t("desk.cards.ascendMirrorConfirm", { name: pending.material.name, level: pending.material.level, name2: current.name, constellation: current.constellation, constellation2: current.constellation + 1 })
                      : t("desk.cards.ascendSameConfirm", { sameCardFuel, name: current.name, constellation: current.constellation, constellation2: current.constellation + 1 })
                  }
                  onCancel={() => setPending(null)}
                  onConfirm={confirmPending}
                />
              )}
            </div>
          )}

          {MOD_SYSTEM_ENABLED && !readOnly && userId && tab === "manage" && (
            <ModChipPanel userId={userId} userCardId={current.userCardId} onChanged={onChanged} />
          )}

          {MARKET_ENABLED && !readOnly && tab === "manage" && !hero && (
            <div className="card-detail__market">
              <div className="bk-label">{t("desk.cards.marketCoins", { coins: coins ?? "—" })}</div>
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
                      message={t("desk.cards.listConfirmMsg", { toLocaleString: pending.value.toLocaleString("en-US"), name: current.name })}
                      onCancel={() => setPending(null)}
                      onConfirm={confirmPending}
                    />
                  )}
                  <p className="bk-note">{listingNote}</p>
                </>
              ) : (
                <p className="bk-note">{t("desk.cards.listLocked", { progress: lockHintOf("market", progress) })}</p>
              )}
            </div>
          )}

          {(readOnly || tab === "manage") && (
            <div className="card-detail__meta">
              <span>ID: {formatNo(current.no, current.total).replace("/", " / ")}</span>
              {current.country && <span>{current.country}</span>}
              {current.globalRank != null && <span>#{current.globalRank}</span>}
              {current.pp != null && (
                <span>{Math.round(Number(current.pp)).toLocaleString("en-US")}pp</span>
              )}
            </div>
          )}

          {(readOnly || tab === "skills") && (
            <div className="card-detail__skills" data-tutorial-id="card-detail-skills">
              <div className="card-detail__reroll-head">
                <div className="bk-label">{t("desk.cards.skills")}</div>
                {!readOnly && !hero && rerollInfo && (
                  <span className="card-detail__reroll-pity">
                    {t("desk.cards.rerollCostInfo", { selectReady: rerollInfo.selectReady
                      ? t("desk.cards.rerollPickReady", { pityInterval: rerollInfo.pityInterval })
                      : t("desk.cards.rerollPity", { skillRerollCount: rerollInfo.skillRerollCount, pityInterval: rerollInfo.pityInterval - 1 }), shards: rerollInfo.cost.shards, rarity: rarityName(current.rarity, getLocale()), coins: rerollInfo.cost.coins })}
                  </span>
                )}
              </div>
              {face.skills.map((skill, i) => {
                const def = skillById(skill.id)
                const descText = def ? describeSkill(def) : ""
                const canReroll = !readOnly && !hero && rerollInfo && rerollInfo.candidates.length > 0
                const isPicking = selectingSlot === i && rerollInfo?.selectReady
                return (
                  <div
                    className="card-detail__skill"
                    key={`${skill.id}-${i}`}
                    style={{ "--el": ELEMENT_COLOR[skill.element] } as CSSProperties}
                  >
                    <div className="card-detail__skill-head">
                      <span
                        className="card-detail__element"
                        style={{ "--el": ELEMENT_COLOR[skill.element] } as CSSProperties}
                        title={ELEMENT_LABEL[skill.element]}
                      >
                        {ELEMENT_LABEL[skill.element]}
                      </span>
                      <b>{skill.name}</b>
                      <span className="card-detail__cost">
                        {skill.passive ? t("desk.cards.passive") : t("desk.cards.activeAp", { ap: skill.ap })}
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
                            ? t("desk.cards.rerolling")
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
                            disabled={busy !== null}
                            onClick={() => void doReroll(i, cand.id)}
                          >
                            <div className="card-detail__reroll-opt-top">
                              <span
                                className="card-detail__element"
                                style={{ "--el": ELEMENT_COLOR[cand.element] } as CSSProperties}
                              >
                                {ELEMENT_LABEL[cand.element]}
                              </span>
                              <b>{cand.name}</b>
                              <span className="card-detail__cost">
                                {cand.passive ? t("desk.cards.passive") : t("desk.cards.activeAp", { ap: cand.ap })}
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
                  {hero ? t("desk.cards.heroNoReroll") : t("desk.cards.listedNoRerollHint")}
                </p>
              )}
            </div>
          )}

          {MARKET_ENABLED && !readOnly && tab === "manage" && !hero && (
            <div className="card-detail__dispose">
              <div className="bk-label">{t("desk.cards.dispose")}</div>
              <div className="card-detail__actions">
                <button
                  type="button"
                  className="bk-btn bk-btn--danger"
                  onClick={() => setPending({ kind: "dismantle" })}
                  disabled={busy !== null || listed}
                  title={listed ? t("desk.cards.listedNoDismantle") : undefined}
                >
                  <LuTrash2 size={14} aria-hidden />
                  {busy === "dismantle" ? t("desk.cards.dismantling") : t("desk.cards.dismantleBtn", { SHARDS_PER_DISMANTLE, rarity: rarityName(current.rarity, getLocale()) })}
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
            </div>
          )}

          {(readOnly || tab === "manage") && (
            <p className="bk-note">
              {readOnly
                ? t("desk.cards.codexBaseNote")
                : t("desk.cards.dismantleNote", { SHARDS_PER_DISMANTLE, rarity: rarityName(current.rarity, getLocale()) })}
            </p>
          )}

          {(readOnly || tab === "manage") && current.profileUrl && (
            <a className="bk-btn bk-btn--ghost card-detail__link" href={current.profileUrl} target="_blank" rel="noreferrer">
              {t("desk.cards.viewOsuProfile")}
              <i aria-hidden>›</i>
            </a>
          )}
        </div>
      </div>
    </div>,
    document.body,
  )
}
