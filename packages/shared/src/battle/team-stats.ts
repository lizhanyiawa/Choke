import { BENCH_HP_WEIGHT, BENCH_WEIGHT, FIELD_WEIGHT } from "./config"
import { playerResist, type StatContext } from "./engine-parts/stats"
import { mitigation } from "./rules"
import { calcTeamHpMax, type BattleCard } from "./types"

/** 减伤要对着某个敌人算：物理看它的 ATK，魔法看它的 INT */
export interface EnemyPeak {
  atk: number
  int: number
}

/**
 * 队伍战斗属性：只对已有的卡面数值做求和与平均，不引入新规则。
 * 攻击/智力按上场 FIELD_WEIGHT、替补 BENCH_WEIGHT 计入，与战斗里的 statOf 口径一致。
 */
export interface StatBreakdown {
  main: number
  bench: number
  total: number
}

export interface TeamBattleStats {
  /** 队伍血量上限（与战斗 teamHpMax 相同：上场 × 5 + 替补 × 1） */
  hpMax: number
  atk: number
  def: number
  int: number
  /** 四维明细（主力 × 5 + 替补 × 1 = 总和） */
  breakdown: {
    hp: StatBreakdown
    atk: StatBreakdown
    def: StatBreakdown
    int: StatBreakdown
  }
  /** 上场卡开局时的物理减伤率平均值（由 DEF 算出，含替补分摊） */
  physicalReduction: number
  /** 上场卡开局时的魔法减伤率平均值（由 INT 算出，含替补分摊） */
  magicReduction: number
  /** 上场卡暴击率平均值（百分数） */
  crit: number
  /** 上场卡命中率平均值（百分数） */
  hit: number
  /** 上场带迅捷被动的卡数 */
  swiftCount: number
}

export function benchHpBonusOf(benchRawHp: readonly number[]): number {
  return Math.round(benchRawHp.reduce((sum, hp) => sum + hp, 0) * BENCH_HP_WEIGHT)
}

export function teamBattleStats(
  field: BattleCard[],
  bench: BattleCard[] = [],
  enemy: EnemyPeak = { atk: 0, int: 0 },
): TeamBattleStats {
  const sumField = (pick: (card: BattleCard) => number) => field.reduce((sum, card) => sum + pick(card), 0)
  const sumBench = (pick: (card: BattleCard) => number) => bench.reduce((sum, card) => sum + pick(card), 0)
  const avgField = (pick: (card: BattleCard) => number) => (field.length === 0 ? 0 : sumField(pick) / field.length)

  const hpMain = Math.round(sumField((card) => card.stats.hpContribution) * FIELD_WEIGHT)
  const hpBench = Math.round(sumBench((card) => card.stats.hpContribution) * BENCH_HP_WEIGHT)
  const hpMax = field.length === 0 ? 0 : calcTeamHpMax(field, bench)

  const atkMain = Math.round(sumField((card) => card.stats.atk) * FIELD_WEIGHT)
  const atkBench = Math.round(sumBench((card) => card.stats.atk) * BENCH_WEIGHT)
  const atk = atkMain + atkBench

  const defMain = Math.round(sumField((card) => card.stats.def) * FIELD_WEIGHT)
  const defBench = Math.round(sumBench((card) => card.stats.def) * BENCH_WEIGHT)
  const def = defMain + defBench

  const intMain = Math.round(sumField((card) => card.stats.int) * FIELD_WEIGHT)
  const intBench = Math.round(sumBench((card) => card.stats.int) * BENCH_WEIGHT)
  const int = intMain + intBench

  const opening: StatContext = {
    cards: field,
    bench,
    teamHp: hpMax,
    teamHpMax: hpMax,
    teamStatuses: [],
    playerSupports: [],
  }

  return {
    hpMax,
    atk,
    def,
    int,
    breakdown: {
      hp: { main: hpMain, bench: hpBench, total: hpMax },
      atk: { main: atkMain, bench: atkBench, total: atk },
      def: { main: defMain, bench: defBench, total: def },
      int: { main: intMain, bench: intBench, total: int },
    },
    physicalReduction: avgField((card) => mitigation(playerResist(opening, card, false), enemy.atk)),
    magicReduction: avgField((card) => mitigation(playerResist(opening, card, true), enemy.int)),
    crit: avgField((card) => card.stats.crit),
    hit: avgField((card) => card.stats.hit),
    swiftCount: field.filter((card) => card.skills.some((skill) => skill.passive && skill.swift)).length,
  }
}
