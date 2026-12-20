import { useMemo, type CSSProperties } from "react"
import { LuSparkles, LuTag, LuX } from "react-icons/lu"

import { bpColor } from "@/card/data"
import { HoverTip } from "@/components/HoverTip"
import {
  AnimatedNumber,
  CardStatBarsList,
  useCardStatsCalc,
} from "@/desk/panels/cards/CardStatsBars"
import type { ApiUserCard } from "@/desk/session/api"
import { jobName } from "@/i18n/labels"
import { useLocale } from "@/i18n/locale"
import { useT } from "@/i18n/messages"
import { rarityName } from "@/i18n/rarity"
import { MARKET_ENABLED } from "@choke/shared/feature-flags"
import type { ChipSnapshot } from "@choke/shared/mod-chips/rules"
import { breakthroughCoinCost, expToNext } from "@choke/shared/progression"
import { skillById } from "@choke/shared/skills"
import { SUB_JOBS, defaultSubJobFor, isSubJobOf } from "@choke/shared/sub-jobs"
import type { CardFaceData, Rarity } from "@choke/shared/types"

import { SkillRow } from "./CardSkillsPanel"
import { CardTraitPanel } from "./CardTraitPanel"
import "./card-skills.css"

export interface AlbumInspectorRightProps {
  card: ApiUserCard
  face: CardFaceData
  chips?: readonly ChipSnapshot[]
  isHero: boolean
  levelCap: number
  conCap: number
  userExpPool: number
  userCoins: number
  upgrading: boolean
  canUpgradeNow: boolean
  upgradeNotice: { text: string; error?: boolean } | null
  listingMode: boolean
  onClose: () => void
  onOpenListModal: () => void
  onQuickLevelUp: (count: number) => void
}

function calcQuickUpgradeCost(
  level: number,
  exp: number,
  rarity: Rarity,
  isHero: boolean,
  cap: number,
  steps: number
) {
  let lv = level
  let curExp = exp
  let poolExp = 0
  let coins = 0
  let levels = 0
  while (levels < steps && lv < cap) {
    const need = expToNext(lv, rarity, isHero)
    const missing = Math.max(0, need - curExp)
    poolExp += missing
    curExp = Math.max(0, curExp - need)
    coins += breakthroughCoinCost(lv)
    lv += 1
    levels += 1
  }
  return { levels, poolExp, coins }
}

export function AlbumInspectorRight({
  card,
  face,
  chips = [],
  isHero,
  levelCap,
  conCap,
  userExpPool,
  userCoins,
  upgrading,
  canUpgradeNow,
  upgradeNotice,
  listingMode,
  onClose,
  onOpenListModal,
  onQuickLevelUp,
}: AlbumInspectorRightProps) {
  const t = useT()
  const locale = useLocale()

  const calc = useCardStatsCalc(face, chips)
  const bp = calc.breakdown.total

  const activeSubJob = isSubJobOf(card.subJob, card.job)
    ? card.subJob
    : defaultSubJobFor(card.job)
  const subJobDef = SUB_JOBS[activeSubJob]

  const isMaxLevel = card.level >= levelCap
  const needExp = !isMaxLevel ? expToNext(card.level, card.rarity, isHero) : 0
  const expPct = isMaxLevel
    ? 100
    : needExp > 0
      ? Math.min(100, Math.max(0, (card.exp / needExp) * 100))
      : 0

  const cost1 = useMemo(
    () =>
      isMaxLevel
        ? { levels: 0, poolExp: 0, coins: 0 }
        : calcQuickUpgradeCost(
            card.level,
            card.exp,
            card.rarity,
            isHero,
            levelCap,
            1
          ),
    [card.level, card.exp, card.rarity, isHero, levelCap, isMaxLevel]
  )

  const cost5 = useMemo(
    () =>
      isMaxLevel
        ? { levels: 0, poolExp: 0, coins: 0 }
        : calcQuickUpgradeCost(
            card.level,
            card.exp,
            card.rarity,
            isHero,
            levelCap,
            5
          ),
    [card.level, card.exp, card.rarity, isHero, levelCap, isMaxLevel]
  )

  const conPct = conCap > 0 ? Math.min(100, (card.constellation / conCap) * 100) : 0
  const expShort1 = !isMaxLevel && userExpPool < cost1.poolExp
  const coinShort1 = !isMaxLevel && cost1.coins > 0 && userCoins < cost1.coins
  const upgradeBlockedTip = isMaxLevel
    ? "已达等级上限"
    : expShort1
      ? `经验池不足（还差 ${(cost1.poolExp - userExpPool).toLocaleString("en-US")} EXP）`
      : coinShort1
        ? `突破金币不足（还差 ${(cost1.coins - userCoins).toLocaleString("en-US")} 金币）`
        : ""

  const canUpgrade5 =
    !isMaxLevel &&
    cost5.levels > 0 &&
    userExpPool >= cost5.poolExp &&
    userCoins >= cost5.coins

  return (
    <div className="album-inspector__right">
      {/* ① 头部：卡名 + 稀有度/职业/子职业 + 关闭 */}
      <div className="album-inspector__head">
        <div className="album-inspector__name-wrap">
          <div className="album-inspector__title-line">
            <h2 className="album-inspector__name">{card.name}</h2>
            {(card.stackCount ?? 1) > 1 && (
              <span className="album-inspector__sub">
                同款 ×{card.stackCount}
              </span>
            )}
          </div>
          <div className="album-inspector__meta-line">
            <span>{rarityName(card.rarity, locale)}</span>
            <span aria-hidden>·</span>
            <span>{jobName(card.job, t)}</span>
            <span aria-hidden>·</span>
            <HoverTip tip={subJobDef.desc} align="start">
              <span className="album-inspector__subjob-tag" tabIndex={0}>
                {subJobDef.name}
              </span>
            </HoverTip>
          </div>
        </div>
        <HoverTip tip={t("common.close")} align="end">
          <button
            type="button"
            className="arc-btn arc-btn--ghost arc-btn--sm"
            aria-label={t("common.close")}
            onClick={onClose}
          >
            <LuX aria-hidden />
          </button>
        </HoverTip>
      </div>

      {/* 中部可滚动平铺区：紧致衔接，无巨型留白 */}
      <div className="album-inspector__body">
        {/* ①-b 核心战力快照：大号 BP + 命座星阶进度 + 四维横条 */}
        <section className="album-inspector__sect album-inspector__snapshot">
          <div className="album-inspector__snap-top">
            <HoverTip
              tip="综合战力评估（含四维属性、词条、技能与特质加成）"
              align="start"
            >
              <span
                className="card-stats-bars__bp album-inspector__bp"
                style={{ "--bp": bpColor(bp) } as CSSProperties}
                tabIndex={0}
              >
                <i>BP</i>
                <b>
                  <AnimatedNumber value={bp} />
                </b>
              </span>
            </HoverTip>

            <HoverTip
              tip={`命座星阶 ${card.constellation} / ${conCap}（消耗同名卡或碎片突破可提升四维）`}
              align="end"
            >
              <div className="album-inspector__con" tabIndex={0}>
                <div className="album-inspector__con-row">
                  <span>命座</span>
                  <b className="bk-num">
                    {card.constellation} / {conCap}
                  </b>
                </div>
                <div className="album-inspector__con-track" aria-hidden>
                  <i style={{ width: `${conPct}%` }} />
                </div>
              </div>
            </HoverTip>
          </div>

          <div className="album-inspector__bars">
            <CardStatBarsList face={face} calc={calc} />
          </div>
        </section>

        {/* ② 浓缩「原生特质」 */}
        <CardTraitPanel trait={face.trait} verified={face.traitVerified} compact />

        {/* ③ 浓缩「技能配置」（只读展示，复用 SkillRow） */}
        <section className="card-sk card-inspect__sect card-inspect__tone--cool album-inspector__sect">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="card-sk__strong text-sm font-semibold leading-snug text-white">
              技能配置
            </h3>
            <span className="card-sk__slots">
              {face.skills.length} 个技能
            </span>
          </div>
          {face.skills.length > 0 ? (
            <ul className="card-sk__list mt-2 divide-y divide-white/[0.06]">
              {face.skills.map((sk, idx) => (
                <SkillRow
                  key={`${sk.id ?? sk.name}-${idx}`}
                  def={skillById(sk.id)}
                  fallback={sk}
                  compact
                />
              ))}
            </ul>
          ) : (
            <p className="card-sk__dim mt-2 text-xs text-white/55">
              暂无已配置技能。
            </p>
          )}
        </section>

        {/* ④ 浓缩「等级与经验进度」 */}
        <section className="album-inspector__sect album-inspector__level">
          <div className="album-inspector__lv-head">
            <div className="album-inspector__lv-title">
              <h3>等级与经验</h3>
              <span className="album-inspector__lv-badge bk-num">
                Lv.{card.level} / {levelCap}
              </span>
            </div>
            <span className="album-inspector__pool bk-num">
              经验池 {userExpPool.toLocaleString("en-US")} EXP
            </span>
          </div>

          <div
            className="album-inspector__exp-block"
            data-tutorial-id="card-exp-pool"
          >
            <div className="album-inspector__exp-row bk-num">
              <span>
                {isMaxLevel
                  ? "MAX · 已达等级上限"
                  : `EXP ${card.exp.toLocaleString("en-US")} / ${needExp.toLocaleString("en-US")}`}
              </span>
              <span className="album-inspector__muted">
                {isMaxLevel
                  ? "无需继续投入"
                  : `还差 ${Math.max(0, needExp - card.exp).toLocaleString("en-US")}`}
              </span>
            </div>
            <div
              className="card-inspect__exp-track"
              role="progressbar"
              aria-valuenow={Math.round(expPct)}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div
                className="card-inspect__exp-fill"
                style={{ width: `${expPct}%` }}
              />
            </div>
          </div>

          {!isMaxLevel && (
            <div className="album-inspector__cost-hints bk-num">
              <span className={expShort1 || coinShort1 ? "is-short" : ""}>
                +1 需 {cost1.poolExp.toLocaleString("en-US")} EXP
                {cost1.coins > 0
                  ? ` + ${cost1.coins.toLocaleString("en-US")} 金币`
                  : ""}
              </span>
              {cost5.levels > 1 && (
                <span
                  className={
                    userExpPool < cost5.poolExp || userCoins < cost5.coins
                      ? "is-short"
                      : ""
                  }
                >
                  +{cost5.levels} 需 {cost5.poolExp.toLocaleString("en-US")} EXP
                  {cost5.coins > 0
                    ? ` + ${cost5.coins.toLocaleString("en-US")} 金币`
                    : ""}
                </span>
              )}
            </div>
          )}
        </section>
      </div>

      {/* 底部固定操作栏 */}
      <div className="album-inspector__foot">
        {upgradeNotice && (
          <p
            className={
              upgradeNotice.error
                ? "album-batch__alert"
                : "album-inspector__ok"
            }
            role="status"
          >
            {upgradeNotice.text}
          </p>
        )}
        <div className="album-inspector__btns">
          {card.uuid ? (
            <a
              className="arc-btn arc-btn--sm"
              href={`/cards/${card.uuid}`}
              target="_blank"
              rel="noreferrer"
            >
              <LuSparkles aria-hidden />
              完整详情 / 养成
            </a>
          ) : (
            <button type="button" className="arc-btn arc-btn--sm" disabled>
              <LuSparkles aria-hidden />
              完整详情 / 养成
            </button>
          )}
          {MARKET_ENABLED && listingMode && !isHero && (
            <button
              type="button"
              className="arc-btn arc-btn--sm"
              onClick={onOpenListModal}
            >
              <LuTag aria-hidden />
              上架市场
            </button>
          )}
        </div>
        <div className="album-inspector__level-btns">
          {upgradeBlockedTip ? (
            <HoverTip
              tip={upgradeBlockedTip}
              block
              align="start"
              className="album-inspector__level-primary-tip"
            >
              <span className="album-inspector__btn-tip" tabIndex={0}>
                <button
                  type="button"
                  className="arc-btn arc-btn--primary"
                  disabled={upgrading || !canUpgradeNow}
                  data-telemetry={cost1.coins > 0 ? "card.breakthrough" : "card.level_up"}
                  onClick={() => onQuickLevelUp(1)}
                >
                  {upgrading
                    ? "升级中…"
                    : isMaxLevel
                      ? "已达等级上限"
                      : cost1.coins > 0
                        ? "突破并升级"
                        : "升级 +1"}
                </button>
              </span>
            </HoverTip>
          ) : (
            <button
              type="button"
              className="arc-btn arc-btn--primary"
              disabled={upgrading || !canUpgradeNow}
              data-telemetry={cost1.coins > 0 ? "card.breakthrough" : "card.level_up"}
              onClick={() => onQuickLevelUp(1)}
            >
              {upgrading
                ? "升级中…"
                : cost1.coins > 0
                  ? "突破并升级"
                  : "升级 +1"}
            </button>
          )}
          {!isMaxLevel && (
            <button
              type="button"
              className="arc-btn"
              disabled={upgrading || !canUpgradeNow}
              data-telemetry="card.level_up5"
              onClick={() => onQuickLevelUp(5)}
            >
              {canUpgrade5 || cost5.levels >= 5 ? "连升 +5" : `连升 +${cost5.levels}`}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
