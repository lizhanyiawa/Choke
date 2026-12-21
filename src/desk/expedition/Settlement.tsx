import { useEffect } from "react"

import { playSfx } from "@/audio/sfx"
import { HudIcon } from "@/desk/hud/HudIcon"
import { RewardChips, rewardLines } from "@/desk/ui/Rewards"
import { mapStarTier } from "@choke/shared/expedition/loot"
import type {
  ExpeditionPoolCard,
  ExpeditionSettlement,
} from "@choke/shared/expedition/view"

import { CardExpStrip } from "@/expedition/CardExpStrip"
import { Stars } from "@/expedition/Stars"
import { useT, translate } from "@/i18n/messages"
import { getLocale } from "@/i18n/locale"

const END_TEXT: Record<ExpeditionSettlement["end"], string> = {
  get cleared() {
    return translate(getLocale(), "desk.expedition.endCleared")
  },
  get early() {
    return translate(getLocale(), "desk.expedition.endEarly")
  },
  get abandoned() {
    return translate(getLocale(), "desk.expedition.endAbandoned")
  },
  get expired() {
    return translate(getLocale(), "desk.expedition.endExpired")
  },
}

/** 没拿到奖励时说清楚为什么，不只写「没有奖励」 */
const EMPTY_TEXT: Record<ExpeditionSettlement["end"], string> = {
  get cleared() {
    return translate(getLocale(), "desk.expedition.emptyCleared")
  },
  get early() {
    return translate(getLocale(), "desk.expedition.emptyEarly")
  },
  get abandoned() {
    return translate(getLocale(), "desk.expedition.emptyAbandoned")
  },
  get expired() {
    return translate(getLocale(), "desk.expedition.emptyExpired")
  },
}

/**
 * 远征结算：地图收起后，远征面板中间浮起一块玻璃结算单。
 * 左边成绩（星数、威胁档位、通关目标），右边奖励和卡牌经验；内容和扁平页面的 Settlement 一致。
 * 点「收下」回到地图台。
 */
export function Settlement({
  result,
  mapName,
  pool,
  onDone,
}: {
  result: ExpeditionSettlement
  mapName: string
  pool: readonly ExpeditionPoolCard[]
  onDone: () => void
}) {
  const t = useT()
  const rewards = rewardLines(result.rewards)
  const cardExp = result.rewards.cardExp ?? 0
  useEffect(() => {
    playSfx(result.end === "cleared" ? "success" : "tick")
  }, [result.end])

  return (
    <div className="xd-settle" data-hud-backdrop>
      <section
        className="xd-settle__card hud-plate"
        data-end={result.end}
        aria-label={t("desk.expedition.settleAria")}
      >
        <div className="xd-settle__score">
          <span className="hud-chip hud-chip--pink">{t("desk.expedition.eyebrow")}</span>
          <h2 className="xd-settle__title">{END_TEXT[result.end]}</h2>
          <p className="xd-settle__map">{mapName}</p>
          {result.maxStars > 0 && (
            <div className="xd-settle__stars">
              <Stars
                got={mapStarTier(result.stars, result.maxStars)}
                total={3}
              />
              <p className="xd-settle__meta hud-num">
                {t("desk.expedition.starsThreat", { stars: result.stars, maxStars: result.maxStars, tier: result.tier > 0 ? t("desk.expedition.tierN", { tier: result.tier }) : t("desk.expedition.tierNone") })}
              </p>
            </div>
          )}
          {result.objectives.length > 0 && (
            <section className="xd-settle__block" aria-label={t("desk.expedition.objectives2")}>
              <h3>{t("desk.expedition.objectives2")}</h3>
              <ul className="xd-settle__objectives">
                {result.objectives.map((objective) => (
                  <li
                    key={objective.text}
                    data-met={objective.met || undefined}
                  >
                    <HudIcon name={objective.met ? "check" : "minus"} />
                    <span>{objective.text}</span>
                    <b>{objective.met ? t("desk.expedition.met") : t("desk.expedition.unmet")}</b>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>

        <div className="xd-settle__loot">
          <section className="xd-settle__block" aria-label={t("desk.expedition.rewards")}>
            <h3>{t("desk.expedition.rewards")}</h3>
            {rewards.length > 0 ? (
              <RewardChips lines={rewards} />
            ) : (
              <p className="xd-settle__empty">{EMPTY_TEXT[result.end]}</p>
            )}
            {result.viaMail && (
              <p className="xd-settle__mail">
                <HudIcon name="mail" />
                {t("desk.expedition.viaMailNote")}
              </p>
            )}
          </section>
          {pool.length > 0 && cardExp > 0 && (
            <section className="xd-settle__block" aria-label={t("desk.expedition.cardExpAria")}>
              <CardExpStrip cards={pool} gainedExp={cardExp} />
            </section>
          )}
          <button
            type="button"
            className="hud-btn hud-btn--primary hud-btn--lg hud-btn--block xd-settle__done"
            data-sfx="none"
            onClick={onDone}
          >
            {rewards.length > 0 || cardExp > 0
              ? t("desk.expedition.collectBack")
              : t("desk.expedition.backToMapTable")}
          </button>
        </div>
      </section>
    </div>
  )
}
