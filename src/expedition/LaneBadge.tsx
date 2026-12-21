import type { ExpeditionNodePreview } from "@choke/shared/expedition/view"

import { HoverTip } from "@/components/HoverTip"
import { useT } from "@/i18n/messages"

import "./lane.css"

export type LaneMeta = NonNullable<ExpeditionNodePreview["lane"]>
export type RewardPreview = NonNullable<ExpeditionNodePreview["rewardPreview"]>

export const laneStars = (lane: LaneMeta) => "★".repeat(lane.stars)

const REWARD_KEYS = ["coins", "cardExp", "expPool", "shards"] as const

/** 分叉口 / 预览节点上的档位说明：几星、风险档、奖励加成和固定奖励，每项都有 HoverTip */
export function LaneBadge({ lane, reward }: { lane?: LaneMeta; reward?: RewardPreview }) {
  const t = useT()
  const rewardText = REWARD_KEYS.flatMap((key) => {
    const value = reward?.[key]
    return value ? [t(`lane.reward.${key}`, { n: value.toLocaleString("en-US") })] : []
  })
  if (!lane && rewardText.length === 0) return null
  const risk = lane ? t(`lane.risk.${lane.risk}`) : ""
  return (
    <div className="xp-lane">
      {lane && (
        <HoverTip side="bottom" align="start" tip={<span>{t("lane.tip", { stars: lane.stars, risk })}</span>}>
          <span className="xp-lane__badge" data-risk={lane.risk} tabIndex={0}>
            <b aria-hidden>{laneStars(lane)}</b>
            <span>{t("lane.badge", { stars: lane.stars, risk })}</span>
          </span>
        </HoverTip>
      )}
      {lane?.bonusPct !== undefined && lane.bonusPct > 0 && (
        <HoverTip side="bottom" align="start" tip={<span>{t("lane.bonus.tip")}</span>}>
          <span className="xp-lane__chip xp-lane__chip--bonus" tabIndex={0}>
            {t("lane.bonus", { n: lane.bonusPct })}
          </span>
        </HoverTip>
      )}
      {rewardText.length > 0 && (
        <HoverTip side="bottom" align="start" tip={<span>{t("lane.reward.tip")}</span>}>
          <span className="xp-lane__rewards" tabIndex={0}>
            {rewardText.join(" · ")}
          </span>
        </HoverTip>
      )}
    </div>
  )
}
