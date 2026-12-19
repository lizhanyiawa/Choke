import type { Condition, EnemyAi, EnemyMove } from "./content"
import type { BattleState, EnemyIntent } from "./types"

/** 条件求值上下文：支持完整 BattleState 或单测传入的轻量上下文 */
export type AiContext = Pick<BattleState, "turn" | "enemySupports" | "playerSupports"> &
  Partial<Pick<BattleState, "teamHp" | "teamHpMax" | "defenseTier" | "cards" | "teamStatuses" | "fleeTriggered">> & {
    enemy: Pick<BattleState["enemy"], "hp" | "hpMax"> &
      Partial<Pick<BattleState["enemy"], "statuses" | "shield" | "moveUses" | "moveLastTurn">>
  }

export function evalCondition(cond: Condition, ctx: AiContext): boolean {
  if ("turnMod" in cond) return ctx.turn % cond.turnMod[0] === cond.turnMod[1]
  if ("turnAtLeast" in cond) return ctx.turn >= cond.turnAtLeast
  if ("supportStacks" in cond) {
    const { support, gte, lte } = cond.supportStacks
    const stacks = ctx.enemySupports.find((s) => s.id === support)?.stacks ?? 0
    return (gte === undefined || stacks >= gte) && (lte === undefined || stacks <= lte)
  }
  if ("hpBelow" in cond) return ctx.enemy.hp / ctx.enemy.hpMax < cond.hpBelow
  if ("playerSupportsAtLeast" in cond) {
    const nonDefenseCount = ctx.playerSupports.filter((s) => s.kind !== "defense").length
    return nonDefenseCount >= cond.playerSupportsAtLeast
  }
  if ("enemySupportsBelow" in cond) {
    return ctx.enemySupports.length < cond.enemySupportsBelow
  }
  if ("playerHpBelow" in cond) {
    const ratio = ctx.teamHpMax ? (ctx.teamHp ?? ctx.teamHpMax) / ctx.teamHpMax : 1
    return ratio < cond.playerHpBelow
  }
  if ("playerHpAtLeast" in cond) {
    const ratio = ctx.teamHpMax ? (ctx.teamHp ?? ctx.teamHpMax) / ctx.teamHpMax : 1
    return ratio >= cond.playerHpAtLeast
  }
  if ("playerDefenseAtLeast" in cond) {
    return (ctx.defenseTier ?? 0) >= cond.playerDefenseAtLeast
  }
  if ("playerSupportKindAtLeast" in cond) {
    const count = ctx.playerSupports.filter((s) => s.kind === cond.playerSupportKindAtLeast.kind && !s.bannedTurns).length
    return count >= cond.playerSupportKindAtLeast.count
  }
  if ("enemySupportKindBelow" in cond) {
    const count = ctx.enemySupports.filter((s) => s.kind === cond.enemySupportKindBelow.kind && !s.bannedTurns).length
    return count < cond.enemySupportKindBelow.count
  }
  if ("hasStatus" in cond) {
    return (ctx.enemy.statuses ?? []).some((s) => s.id === cond.hasStatus)
  }
  if ("notHasStatus" in cond) {
    return !(ctx.enemy.statuses ?? []).some((s) => s.id === cond.notHasStatus)
  }
  if ("playerHasStatus" in cond) {
    const sid = cond.playerHasStatus
    const inTeam = (ctx.teamStatuses ?? []).some((s) => s.id === sid)
    const inCards = (ctx.cards ?? []).some((c) => !c.down && c.statuses.some((s) => s.id === sid))
    return inTeam || inCards
  }
  if ("playerNotHasStatus" in cond) {
    const sid = cond.playerNotHasStatus
    const inTeam = (ctx.teamStatuses ?? []).some((s) => s.id === sid)
    const inCards = (ctx.cards ?? []).some((c) => !c.down && c.statuses.some((s) => s.id === sid))
    return !inTeam && !inCards
  }
  if ("shieldBroken" in cond) {
    const broken = (ctx.enemy.shield ?? 1) === 0
    return broken === cond.shieldBroken
  }
  if ("fleeTriggered" in cond) {
    return Boolean(ctx.fleeTriggered) === cond.fleeTriggered
  }
  if ("all" in cond) return cond.all.every((c) => evalCondition(c, ctx))
  if ("any" in cond) return cond.any.some((c) => evalCondition(c, ctx))
  return !evalCondition(cond.not, ctx)
}

function buildIntent(moveId: string, move: EnemyMove, ctx: AiContext, index: number): EnemyIntent {
  let fields = { ...move }
  for (const { when, ...patch } of move.variants ?? []) {
    if (evalCondition(when, ctx)) fields = { ...fields, ...patch }
  }
  const intent: EnemyIntent = {
    id: `${moveId}-${ctx.turn}-${index}`,
    kind: fields.kind,
    label: fields.label,
    element: fields.element,
    power: fields.power,
    hits: fields.hits,
    desc: fields.desc,
  }
  if (fields.causesDown) intent.causesDown = true
  if (fields.hardToInterrupt) intent.hardToInterrupt = true
  if (fields.breakTier) intent.breakTier = fields.breakTier
  if (fields.healPct !== undefined) intent.healPct = fields.healPct
  if (fields.supportId) intent.supportId = fields.supportId
  if (fields.chargedUltimate) intent.isChargedUltimate = true
  if (fields.status) intent.statusId = fields.status
  return intent
}

function canUseMove(
  moveId: string,
  move: EnemyMove,
  entry: { cooldown?: number; maxUses?: number },
  ctx: AiContext,
): boolean {
  const maxUses = entry.maxUses ?? move.maxUses
  if (maxUses !== undefined && (ctx.enemy.moveUses?.[moveId] ?? 0) >= maxUses) {
    return false
  }
  const cooldown = entry.cooldown ?? move.cooldown
  if (cooldown !== undefined) {
    const lastTurn = ctx.enemy.moveLastTurn?.[moveId]
    if (lastTurn !== undefined && ctx.turn - lastTurn < cooldown) {
      return false
    }
  }
  return true
}

/** 按脚本生成本回合的敌方意图（公开给玩家看） */
export function intentsFor(ai: EnemyAi, ctx: AiContext): EnemyIntent[] {
  const picked: string[] = []
  let lastWhen: boolean | null = null
  for (const entry of ai.script) {
    if ("always" in entry) {
      if (canUseMove(entry.always, ai.moves[entry.always]!, entry, ctx)) {
        picked.push(entry.always)
      }
      lastWhen = null
    } else if ("use" in entry) {
      const condOk = evalCondition(entry.when, ctx)
      const moveOk = condOk && canUseMove(entry.use, ai.moves[entry.use]!, entry, ctx)
      lastWhen = moveOk
      if (moveOk) picked.push(entry.use)
    } else {
      if (lastWhen === false && canUseMove(entry.otherwise, ai.moves[entry.otherwise]!, entry, ctx)) {
        picked.push(entry.otherwise)
      }
      lastWhen = null
    }
  }
  return picked.map((moveId, index) => buildIntent(moveId, ai.moves[moveId]!, ctx, index))
}
