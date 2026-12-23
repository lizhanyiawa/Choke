import type { CSSProperties } from "react"

/**
 * 远征大厅「继续远征」→ 远征地图 4.65s 编排入场动画时间轴配置。
 * 调整 `TIMING_SCALE` 可统一缩放全部阶段的延迟与时长（1 = 标准 4.65s 节奏）。
 */
export const TIMING_SCALE = 1

export const TIMING = {
  /** 1. 手风琴退场 + 「进行中」横幅内部从左到右错开淡出 (0 ~ 1000ms) */
  bannerExitStart: 0,
  bannerStagger: 115,
  bannerContentFadeDur: 540,

  /** 2. 空卡片 FLIP 扩张覆盖全屏 + 边框/圆角消除 (750 ~ 1900ms) */
  expandStart: 750,
  expandDur: 1000,
  borderFadeStart: 1500,
  borderFadeDur: 400,

  /** 3. 地图背景与等距棋盘主体淡入落位 (1650 ~ 2550ms) */
  stageInStart: 1650,
  stageInDur: 900,

  /** 4. 左上角 STEP 信息卡进入 (2300 ~ 2850ms) */
  hudTlStart: 2300,
  hudTlDur: 550,

  /** 5. 右下角折角血条 + 大号 HP 数字滑升 (2550 ~ 3250ms) */
  gaugeStart: 2550,
  gaugeDur: 700,

  /** 6. 右下角首发卡牌 + 虚线空槽逐张弹入 (3050ms 起，每张间隔 150ms) */
  cardsStart: 3050,
  cardsStagger: 150,
  cardDur: 340,

  /** 7. 帮助与部队编制按钮进入 (3750 ~ 4150ms) */
  brActionsStart: 3750,
  brActionsDur: 400,

  /** 8. 右侧「路线选择」面板从右侧滑入 (3950 ~ 4400ms) */
  routePanelStart: 3950,
  routePanelDur: 450,

  /** 9. 左下角功能栏淡入收尾 (4200 ~ 4650ms) */
  hudBlStart: 4200,
  hudBlDur: 450,

  totalDur: 4650,
} as const

export const ms = (value: number): number => Math.round(value * TIMING_SCALE)

/** 供 RunView 挂载时（在 expandStart 时刻挂载）使用的 CSS 变量：所有延迟减去 expandStart */
export function runChoreoVars(): CSSProperties {
  const base = TIMING.expandStart
  return {
    "--xp-ch-stage-delay": `${ms(TIMING.stageInStart - base)}ms`,
    "--xp-ch-stage-dur": `${ms(TIMING.stageInDur)}ms`,
    "--xp-ch-tl-delay": `${ms(TIMING.hudTlStart - base)}ms`,
    "--xp-ch-tl-dur": `${ms(TIMING.hudTlDur)}ms`,
    "--xp-ch-gauge-delay": `${ms(TIMING.gaugeStart - base)}ms`,
    "--xp-ch-gauge-dur": `${ms(TIMING.gaugeDur)}ms`,
    "--xp-ch-cards-delay": `${ms(TIMING.cardsStart - base)}ms`,
    "--xp-ch-cards-stagger": `${ms(TIMING.cardsStagger)}ms`,
    "--xp-ch-card-dur": `${ms(TIMING.cardDur)}ms`,
    "--xp-ch-actions-delay": `${ms(TIMING.brActionsStart - base)}ms`,
    "--xp-ch-actions-dur": `${ms(TIMING.brActionsDur)}ms`,
    "--xp-ch-route-delay": `${ms(TIMING.routePanelStart - base)}ms`,
    "--xp-ch-route-dur": `${ms(TIMING.routePanelDur)}ms`,
    "--xp-ch-bl-delay": `${ms(TIMING.hudBlStart - base)}ms`,
    "--xp-ch-bl-dur": `${ms(TIMING.hudBlDur)}ms`,
  } as CSSProperties
}

export interface BannerRect {
  left: number
  top: number
  width: number
  height: number
}
