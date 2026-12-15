import { HoverTip } from "@/components/HoverTip"
import { TRAITS } from "@choke/shared/content"
import { isTraitId, traitPowerBonus } from "@choke/shared/traits"

import "./card-skills.css"

export interface CardTraitPanelProps {
  trait: string | null | undefined
  /** 本人认领的特质 */
  verified?: boolean
  /** 紧凑模式（用于卡册右侧快捷预览栏） */
  compact?: boolean
}

export function CardTraitPanel({ trait, verified, compact = false }: CardTraitPanelProps) {
  const def = isTraitId(trait) ? TRAITS[trait] : null
  const bonusPct = Math.round(traitPowerBonus(trait) * 100)

  return (
    <section
      className={`card-sk card-inspect__sect card-inspect__tone--amber${compact ? " album-inspector__sect" : ""}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
        <h3 className={`card-sk__strong font-semibold leading-snug text-white ${compact ? "text-sm" : "text-base"}`}>
          原生特质
        </h3>
        <div className="flex flex-wrap items-center justify-end gap-x-2 gap-y-1">
          {def && bonusPct > 0 && (
            <HoverTip
              align="end"
              tip={`所有有效特质统一提供 +${bonusPct}% 战力评估加成，已计入上方战斗属性的 BP。`}
            >
              <span className="card-sk__bonus" tabIndex={0}>
                {compact ? `战力 +${bonusPct}%` : `战力评估 +${bonusPct}%`}
              </span>
            </HoverTip>
          )}
          {verified ? (
            <HoverTip align="end" tip="已由本人认领特质覆盖初始随机特质。">
              <span className="card-sk__verified" tabIndex={0}>
                {compact ? "本人认领" : "本人认领生效"}
              </span>
            </HoverTip>
          ) : (
            <span className="card-sk__dim text-xs text-white/45">
              {compact ? "先天锁定" : "先天锁定 · 不可重洗"}
            </span>
          )}
        </div>
      </div>

      {def ? (
        <div className={`${compact ? "mt-2" : "mt-3"} flex flex-col gap-1`}>
          <p className="card-sk__strong flex flex-wrap items-center gap-2 text-sm font-semibold text-white">
            <span className="card-sk__mark text-xs text-amber-300/70" aria-hidden>
              ◆
            </span>
            {def.name}
          </p>
          <p className={`card-sk__body leading-relaxed text-white/85 ${compact ? "text-xs" : "text-sm"}`}>
            {def.effect}
          </p>
          <p className="card-sk__quip text-xs italic leading-relaxed text-white/55">「{def.quip}」</p>
        </div>
      ) : (
        <p className={`card-sk__dim ${compact ? "mt-2 text-xs" : "mt-3 text-sm"} text-white/55`}>该卡暂无原生特质。</p>
      )}
    </section>
  )
}
