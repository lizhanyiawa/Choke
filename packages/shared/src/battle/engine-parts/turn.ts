import { MAX_SUPPORT_SLOTS, type BattleCard, type BattleState, type EnemyIntent } from "../types"
import {
  BATTLE_STAT_SCALE,
  DOWN_RESIST_CONFIG,
  PREEMPTIVE_POWER,
  PREEMPTIVE_RATE,
  REGEN_TEAM_CAP,
  SUPPORT_PROC_RATE,
  TEAM_STATUS_DEFAULT,
  TEAM_STATUS_NAME,
} from "../config"
import { comboMultiplier, elementMultiplier, mitigation } from "../rules"
import { takeNfCharge, EZ_DEFENSE_CARRY, HR_DAMAGE_TAKEN, HD_TAUNT_WEIGHT, HR_SD_DAMAGE_TAKEN } from "../../mod-chips/rules"

import {
  roll,
  random,
  pickOne,
  pickWeighted,
  beginAction,
  emit,
  log,
  aliveCards,
  teamEffectSum,
  hasSwift,
  swiftRateOf,
} from "./core"
import { hasMod, hasSynergy, teamHasMod, takeTeamTurnOnce, takeTeamNfShield } from "./mods"
import {
  statOf,
  manualDefenseTier,
  armorSupportTier,
  playerResist,
  incomingDamageFactor,
  applyShell,
  enemyDefence,
  enemySupportStatBonus,
  enemyWardFactor,
  playerPoisonBoostMult,
  suppressionEffects,
} from "./stats"
import { refreshEnemyIntents, rollCardTriggers, ageSupports } from "./upkeep"
import { activeWeaknesses, noteWeaknessHit, healParty, consumeEnemyBarrier, consumePlayerBarrier, checkFleeTrigger } from "./damage"
import type { EncounterDef } from "../content"
import { addOrStackStatus, checkEnemyWakeUp } from "./status"

/**
 * 我方回合开始自动序列（严格遵循 §6.1 & §8.1 顺序）：
 * 1. 侧面支援自动行动（攻击型 60% 发动率，50% 伤害，每段命中按支援的 combo 字段加 Combo）
 * 2. 迅捷卡抢攻判定（带迅捷被动的卡，70% 伤害，命中 +1 Combo）
 * 3. 主队开始消费 AP
 */
export function runPlayerTurnStartSequence(state: BattleState) {
  // 敌方处于【睡眠】时，跳过回合初自动支援攻击与迅捷抢攻，把破醒增伤权留给玩家手动操作
  if (state.enemy.hardControl === "sleep") {
    for (const support of state.playerSupports) support.triggered = false
    return
  }
  const summonerBonus = teamEffectSum(state.cards, "supportProcBonus")
  const procPenalty = suppressionEffects(state).supportProcPenalty

  for (const support of state.playerSupports) {
    support.triggered = false
    if (support.bannedTurns && support.bannedTurns > 0) continue
    if (support.kind === "assemble") {
      const need = support.assembleNeed ?? 2
      const prog = support.assembleProgress ?? 0
      if (prog < need) {
        support.assembleProgress = prog + 1
        support.roleText = `组装中 (${support.assembleProgress}/${need})`
        if (support.assembleProgress < need) continue
        support.roleText = "组装完毕 · 每回合蓄能激活"
      }
      // 组装完毕：每回合自动回 1 AP 并触发一次攻击（若配置了 power）
      state.ap = Math.min(state.apMax, state.ap + 1)
      emit(state, { type: "ap", value: state.ap })
      if (!(support.power && support.power > 0)) {
        support.triggered = true
        log(state, `⚙️【${support.name}】组装完成激活：回复 1 AP！`)
        continue
      }
    } else if (support.kind !== "attack") {
      continue
    }

    const procRate = Math.max(0.05, Math.min(0.95, (support.procRate ?? SUPPORT_PROC_RATE) + summonerBonus - procPenalty))
    if (roll(state, "player") > procRate) continue

    support.triggered = true
    const hits = support.hits ?? 1
    const magic = support.element !== "physical"
    const enemyDef = enemyDefence(state, magic)

    emit(state, {
      type: "cutin",
      actor: "support",
      supportId: support.id,
      title: support.name,
      subtitle: "的侧面支援攻击！",
      element: support.element,
    })

    for (let h = 0; h < hits; h += 1) {
      const barrierName = consumeEnemyBarrier(state)
      if (barrierName) {
        emit(state, {
          type: "damage",
          target: "enemy",
          amount: 0,
          element: support.element,
          blocked: true,
          combo: state.combo,
          source: barrierName,
          enemyHpAfter: state.enemy.hp,
        })
        continue
      }
      checkEnemyWakeUp(state)
      state.combo += support.combo ?? 0
      state.maxCombo = Math.max(state.maxCombo, state.combo)
      const elMult = elementMultiplier(
        support.element,
        state.enemy.element,
        state.enemy.traits,
        activeWeaknesses(state.enemy),
      )
      const damage = applyShell(
        state,
        Math.max(
          1,
          Math.round(
            (support.atk ?? 1200 * BATTLE_STAT_SCALE) *
              (support.power ?? 0.5) *
              comboMultiplier(state.combo) *
              elMult *
              (1 - mitigation(enemyDef, support.atk ?? 1200 * BATTLE_STAT_SCALE)) *
              enemyWardFactor(state, magic) *
              random(state, "player", 0.95, 1.05),
          ),
        ),
      )
      state.enemy.hp = Math.max(0, state.enemy.hp - damage)
      emit(state, {
        type: "damage",
        target: "enemy",
        amount: damage,
        element: support.element,
        isWeak: elMult >= 1.2,
        combo: state.combo,
        source: support.name,
        enemyHpAfter: state.enemy.hp,
      })
      log(state, `【支援】${support.name} 命中 ${damage.toLocaleString("en-US")}（Combo ${state.combo}）`)
      noteWeaknessHit(state, support.element)
      if (state.enemy.hp <= 0) {
        state.phase = "won"
        emit(state, { type: "won" })
        return
      }
      if (checkFleeTrigger(state) && state.enemyFled) return
    }
  }

  // 2. 抢攻判定（§10.2：带 swift 迅捷标签，且未中冻结/迟缓）
  const teamFrozen = state.teamStatuses.some((s) => s.id === "freeze")
  if (!teamFrozen) {
    for (let idx = 0; idx < state.cards.length; idx += 1) {
      const card = state.cards[idx]!
      if (card.down || !hasSwift(card)) continue
      if (card.statuses.some((s) => s.id === "slow" || s.id === "stun")) continue
      // 迅捷卡抢攻率（默认 12% 让战中能稳定体验到抢攻垫刀，文档基础 4%+迅捷专精）
      const dtReflexMult = card.trait === "dt_reflex" ? 1.35 : 1
      if (roll(state, "player") > PREEMPTIVE_RATE * swiftRateOf(card) * dtReflexMult) continue
      if (card.trait === "dt_reflex") card.traitPreemptiveThisTurn = true

      const barrierName = consumeEnemyBarrier(state)
      if (barrierName) {
        emit(state, {
          type: "damage",
          target: "enemy",
          amount: 0,
          cardIndex: idx,
          element: "physical",
          blocked: true,
          combo: state.combo,
          source: barrierName,
          enemyHpAfter: state.enemy.hp,
        })
        continue
      }
      checkEnemyWakeUp(state)
      state.combo += 1
      state.maxCombo = Math.max(state.maxCombo, state.combo)
      const damage = applyShell(
        state,
        Math.max(
          1,
          Math.round(
            statOf(state, card, "atk") *
              PREEMPTIVE_POWER *
              comboMultiplier(state.combo) *
              elementMultiplier("physical", state.enemy.element, state.enemy.traits, activeWeaknesses(state.enemy)) *
              (1 - mitigation(enemyDefence(state, false), statOf(state, card, "atk"))) *
              enemyWardFactor(state, false) *
              random(state, "player", 0.95, 1.05),
          ),
        ),
      )
      state.enemy.hp = Math.max(0, state.enemy.hp - damage)
      emit(state, {
        type: "cutin",
        actor: "preemptive",
        cardIndex: idx,
        title: card.name,
        subtitle: "发动迅捷抢攻！（0 AP · 0.7×）",
        element: "physical",
      })
      emit(state, {
        type: "damage",
        target: "enemy",
        amount: damage,
        cardIndex: idx,
        element: "physical",
        combo: state.combo,
        source: `${card.name}·抢攻`,
        enemyHpAfter: state.enemy.hp,
      })
      log(state, `⚡【抢攻】${card.name} 先手突袭 ${damage.toLocaleString("en-US")}（Combo ${state.combo}）`)
      noteWeaknessHit(state, "physical")
      if (state.enemy.hp <= 0) {
        state.phase = "won"
        emit(state, { type: "won" })
        return
      }
      if (checkFleeTrigger(state) && state.enemyFled) return
    }
  }
}

function applyPartyThorns(state: BattleState, primaryTarget: BattleCard): boolean {
  const partyThornsSupport = state.playerSupports.find((s) => s.kind === "thorns" && !s.bannedTurns)
  const cardThorns = primaryTarget.statuses.find((s) => s.id === "thorns")
  if ((!cardThorns && !partyThornsSupport) || state.enemy.hp <= 0) return false
  const thornsRate = Math.max(cardThorns?.amount ?? 0, partyThornsSupport?.amount ?? 0) || 0.45
  const refInt = statOf(state, primaryTarget, "int")
  const reflectDmg = Math.max(
    50,
    Math.round(refInt * thornsRate * (1 - mitigation(state.enemy.int))),
  )
  state.enemy.hp = Math.max(0, state.enemy.hp - reflectDmg)
  emit(state, {
    type: "damage",
    target: "enemy",
    amount: reflectDmg,
    element: "wood",
    source: "荆棘反伤",
    enemyHpAfter: state.enemy.hp,
  })
  log(state, `🌿【荆棘】反击敌方 ${reflectDmg.toLocaleString("en-US")} 魔法伤害！`)
  return true
}

const CARD_LEVEL_STATUSES = new Set(["stun", "petrify", "paralyze", "blind", "silence", "confuse", "slow"])
const CARD_STATUS_META: Record<string, { name: string; amount: number; turns: number }> = {
  stun: { name: "眩晕", amount: 1, turns: 2 },
  petrify: { name: "石化", amount: 1, turns: 2 },
  paralyze: { name: "麻痹", amount: 1, turns: 2 },
  blind: { name: "致盲", amount: 1, turns: 2 },
  silence: { name: "沉默", amount: 1, turns: 2 },
  confuse: { name: "混乱", amount: 0.25, turns: 2 },
  slow: { name: "迟缓", amount: 1, turns: 2 },
}

function applyEnemyInflictedStatus(state: BattleState, statusId: string, target?: BattleCard, zeroPowerDebuff = false) {
  if (statusId === "support_ban") {
    let banned = 0
    for (const sup of state.playerSupports) {
      if (sup.kind !== "defense") {
        sup.bannedTurns = Math.max(sup.bannedTurns ?? 0, 2)
        banned += 1
      }
    }
    log(state, banned > 0 ? `🚫 我方 ${banned} 个侧面支援被【支援排除】封印 2 回合！` : `🚫 敌方施放了【支援排除】！`)
    return
  }
  if (CARD_LEVEL_STATUSES.has(statusId)) {
    const living = aliveCards(state.cards)
    const victim = target ?? (living.find((c) => c.taunt) ?? (living.length > 0 ? pickOne(state, "enemy", living) : undefined))
    if (!victim) return
    const meta = CARD_STATUS_META[statusId]!
    addOrStackStatus(victim.statuses, {
      id: statusId,
      name: meta.name,
      amount: meta.amount,
      turns: meta.turns,
      isDebuff: true,
    })
    log(state, `⚠️ 【${victim.name}】陷入【${meta.name}】（${meta.turns} 回合）！`)
    return
  }
  if (zeroPowerDebuff) {
    addOrStackStatus(state.teamStatuses, {
      id: statusId,
      name: statusId === "fear" ? "恐惧" : statusId === "armor_break" ? "破防" : "衰弱",
      stat: statusId === "armor_break" ? "def" : "atk",
      amount: -0.2,
      turns: 2,
      isDebuff: true,
    })
    return
  }
  addOrStackStatus(state.teamStatuses, {
    id: statusId,
    name: TEAM_STATUS_NAME[statusId] ?? "负面",
    amount: TEAM_STATUS_DEFAULT.amount,
    turns: TEAM_STATUS_DEFAULT.turns,
    stacks: 1,
    isDebuff: true,
  })
}

function intentMoveId(intent: EnemyIntent): string {
  const secondDash = intent.id.lastIndexOf("-")
  const firstDash = secondDash > 0 ? intent.id.lastIndexOf("-", secondDash - 1) : -1
  return firstDash > 0 ? intent.id.slice(0, firstDash) : intent.id
}

function hasAiThrottle(state: BattleState): boolean {
  const { moves, script } = state.enemy.ai
  for (const m of Object.values(moves)) {
    if (m.cooldown !== undefined || m.maxUses !== undefined) return true
  }
  for (const e of script) {
    if ("cooldown" in e && e.cooldown !== undefined) return true
    if ("maxUses" in e && e.maxUses !== undefined) return true
  }
  return false
}

function recordEnemyMoveUse(state: BattleState, intent: EnemyIntent) {
  if (!hasAiThrottle(state)) return
  const moveId = intentMoveId(intent)
  if (!moveId) return
  state.enemy.moveUses ??= {}
  state.enemy.moveLastTurn ??= {}
  state.enemy.moveUses[moveId] = (state.enemy.moveUses[moveId] ?? 0) + 1
  state.enemy.moveLastTurn[moveId] = state.turn
}

function executeEnemyIntent(state: BattleState, intent: EnemyIntent) {
  if (intent.interrupted) {
    log(state, `敌方行动【${intent.label}】已被打断取消！`)
    return
  }
  recordEnemyMoveUse(state, intent)

  // 敌方魅惑（50% 概率打错目标自残 §11.1）
  if (state.enemy.statuses.some((s) => s.id === "charm") && roll(state, "enemy") < 0.5) {
    const selfDmg = Math.round(state.enemy.atk * 1.2)
    state.enemy.hp = Math.max(1, state.enemy.hp - selfDmg)
    emit(state, {
      type: "damage",
      target: "enemy",
      amount: selfDmg,
      element: intent.element,
      source: "魅惑自残",
      enemyHpAfter: state.enemy.hp,
    })
    log(state, `💞 ${state.enemy.name} 受【魅惑】影响攻击失误，对自己造成 ${selfDmg.toLocaleString("en-US")} 伤害！`)
    return
  }

  if (intent.kind === "buff") {
    state.enemy.buff = Math.min(0.6, state.enemy.buff + 0.2)
    log(state, `敌方施放【${intent.label}】，攻击力提升！`)
    return
  }

  if (intent.kind === "heal") {
    const blocked = state.enemy.statuses.some((s) => s.id === "heal_block")
    if (blocked) {
      log(state, `敌方尝试【${intent.label}】，但受【治疗阻断】影响未能回复！`)
      return
    }
    const raw = Math.round(state.enemy.hpMax * (intent.healPct ?? 0.1))
    const prev = state.enemy.hp
    state.enemy.hp = Math.min(state.enemy.hpMax, state.enemy.hp + raw)
    const gained = state.enemy.hp - prev
    log(state, `💚 敌方施放【${intent.label}】，回复了 ${gained.toLocaleString()} 点生命！`)
    return
  }

  if (intent.kind === "add_support") {
    if (state.enemySupports.length < MAX_SUPPORT_SLOTS) {
      const tpl = intent.supportId ? state.enemy.supportCatalog?.[intent.supportId] : undefined
      if (tpl) {
        if (state.enemySupports.some((s) => s.id === tpl.id)) {
          log(state, `敌方施放【${intent.label}】，场上已存在【${tpl.name}】`)
          return
        }
        state.enemySupports.push({ ...tpl })
        log(state, `敌方发动【${intent.label}】，左侧支援栏展开【${tpl.name}】！`)
        return
      }
      state.enemySupports.push({
        id: `enemy-add-${state.turn}-${state.enemySupports.length}`,
        name: "魔物援军",
        kind: "attack",
        element: intent.element,
        atk: Math.round(state.enemy.atk * 0.75),
        power: 0.5,
        hits: 1,
        procRate: 0.6,
        turns: 2,
        roleText: "敌方增援 · 协同攻击",
      })
      log(state, `敌方发动【${intent.label}】，左侧支援栏新增【魔物援军】！`)
    }
    return
  }

  if (intent.kind === "break_support") {
    // 削减/无力化玩家支援（§12 第 8 条：一次性拆毁 ≥2 个强度够得着的支援）
    const breakTier = intent.breakTier ?? 1
    let removed = 0
    let shielded = 0
    let targeted = 0
    let tooStrong = 0
    const shield = Math.min(0.9, teamEffectSum(state.cards, "supportShield"))
    for (let i = state.playerSupports.length - 1; i >= 0 && targeted < 2; i -= 1) {
      const sup = state.playerSupports[i]!
      if (sup.kind === "defense") continue
      if ((sup.tier ?? 1) > breakTier) {
        tooStrong += 1
        continue
      }
      targeted += 1
      if (shield > 0 && roll(state, "enemy") < shield) {
        shielded += 1
        continue
      }
      state.playerSupports.splice(i, 1)
      removed += 1
    }
    log(
      state,
      removed > 0
        ? `💥 敌方发动【${intent.label}】，摧毁了我方右侧 ${removed} 个侧面支援！${shielded > 0 ? `（${shielded} 个被守护光环挡下）` : ""}`
        : shielded > 0
          ? `🛡️ 敌方发动【${intent.label}】，但守护光环挡下了所有拆毁！`
          : tooStrong > 0
            ? `🛡️ 敌方发动【${intent.label}】（拆除强度 ${breakTier}），但拆不动我方强度更高的支援！`
            : `🛡️ 敌方发动【${intent.label}】，但我方没有可被拆毁的侧面支援！`,
    )
    return
  }

  if (intent.kind === "debuff" && intent.power === 0) {
    const sid = intent.statusId ?? "weaken"
    applyEnemyInflictedStatus(state, sid, undefined, true)
    if (!CARD_LEVEL_STATUSES.has(sid) && sid !== "support_ban") {
      log(state, `敌方施放【${intent.label}】，我方全队陷入负面状态！`)
    }
    return
  }

  const living = aliveCards(state.cards)
  if (living.length === 0) return

  // 仅当有嘲讽或带 Down 威胁时才需要选定特定卡牌；普通伤害攻击直接命中我方全队（共享血条）
  const pickTarget = (list: BattleCard[]) =>
    list.some((c) => hasMod(c, "HD"))
      ? pickWeighted(state, "enemy", list, (c) => (hasMod(c, "HD") ? HD_TAUNT_WEIGHT : 1))
      : pickOne(state, "enemy", list)
  const taunter = living.find((c) => c.taunt)
  const taunterIdx = taunter ? state.cards.indexOf(taunter) : -1
  const tanks = living.filter((c) => c.job === "tank")
  const downTarget = intent.causesDown
    ? (taunter ?? (tanks.length > 0 ? pickTarget(tanks) : pickTarget(living)))
    : undefined
  const downSlotIdx = downTarget ? state.cards.indexOf(downTarget) : -1

  const magic = intent.element !== "physical"
  const enemyWeaken = state.enemy.statuses.some((s) => s.id === "weaken") ? -0.2 : 0
  const enemyEnrage = state.enemy.statuses.some((s) => s.id === "enrage") ? 0.4 : 0
  const enemyAura = enemySupportStatBonus(state, magic ? "int" : "atk")
  const chargeUnit = state.enemySupports.find((s) => s.kind === "charge")
  const chargeBoost = (chargeUnit?.stacks ?? 0) * 0.18

  const rawEnemyAtk =
    (magic ? state.enemy.int : state.enemy.atk) *
    Math.max(0.3, 1 + state.enemy.buff + enemyAura + enemyWeaken + enemyEnrage + chargeBoost)

  const avgResist = Math.round(
    living.reduce((sum, c) => sum + playerResist(state, c, magic), 0) / living.length,
  )
  const targetDef = taunter ? playerResist(state, taunter, magic) : avgResist
  // SD 单件：本卡无法享受手动防御的个人减伤（仅嘲讽单吃时按该卡算；全队受击按队伍平均）
  const incoming = incomingDamageFactor(
    state,
    targetDef,
    magic ? state.enemy.int : state.enemy.atk,
    taunter ? hasMod(taunter, "SD") : false,
    taunter,
  )
  const cardTakenMult = (c: BattleCard) =>
    (hasMod(c, "HR") ? 1 + HR_DAMAGE_TAKEN : 1) *
    (hasSynergy(c, "hr-sd") ? 1 + HR_SD_DAMAGE_TAKEN : 1) *
    (c.trait === "hr_masochist" ? 1.02 : 1)
  const takenMult = taunter
    ? cardTakenMult(taunter)
    : living.reduce((sum, c) => sum + cardTakenMult(c), 0) / living.length
  const manualTier = manualDefenseTier(state)
  const armorTier = armorSupportTier(state)
  const defTier = Math.max(manualTier, armorTier)
  const totalRed = 1 - incoming

  emit(state, {
    type: "cutin",
    actor: "enemy",
    title: state.enemy.name,
    subtitle: `施放「${intent.label}」！`,
    element: intent.element,
  })
  if (taunter) {
    emit(state, {
      type: "laser",
      targetSlots: [taunterIdx],
      guardedSlot: taunterIdx,
    })
  }

  let total = 0
  const hits = Math.max(1, intent.hits)
  let reflectedTimes = 0

  for (let i = 0; i < hits; i += 1) {
    const blockedByBarrier = consumePlayerBarrier(state)
    if (blockedByBarrier) {
      emit(state, {
        type: "damage",
        target: "party",
        amount: 0,
        cardIndex: taunter ? taunterIdx : undefined,
        element: intent.element,
        blocked: true,
        source: blockedByBarrier,
        hpAfter: state.teamHp,
      })
      continue
    }
    const damage = Math.max(
      1,
      Math.round(
        rawEnemyAtk *
          intent.power *
          incoming *
          random(state, "enemy", 0.95, 1.05) *
          takenMult,
      ),
    )
    total += damage
    state.teamHp = Math.max(0, state.teamHp - damage)

    // 每一段单独结算并立刻发出事件：血条与数字按段推进，不再合成一个总数
    emit(state, {
      type: "damage",
      target: "party",
      amount: damage,
      cardIndex: taunter ? taunterIdx : undefined,
      element: intent.element,
      source: intent.label,
      hpAfter: state.teamHp,
    })

    // 我方【荆棘】反伤（单卡荆棘或右侧支援栏荆棘藤阵 §11.1）
    if (reflectedTimes < 3 && applyPartyThorns(state, taunter ?? living[0]!)) {
      reflectedTimes += 1
    }

    if (state.teamHp <= 0) break
  }

  log(
    state,
    `${state.enemy.name}「${intent.label}」${taunter ? `被 ${taunter.name} 替死掩护挡下` : `命中 ${state.playerName ?? "我方"}`}，队伍承受 ${total.toLocaleString("en-US")} 伤害${manualTier > 0 || armorTier > 0 ? `（防御合计减免约 ${Math.round(totalRed * 100)}%）` : ""}`,
  )

  if (intent.statusId) {
    applyEnemyInflictedStatus(state, intent.statusId, taunter)
  }

  // 高额攻击附带 Down 判定（§7.3 & §6.8：坦克开高档防御时可抵御 Down）
  if (intent.causesDown && downTarget && state.teamHp > 0 && !downTarget.down) {
    const resistChance =
      downTarget.job === "tank"
        ? DOWN_RESIST_CONFIG.tankBase + defTier * DOWN_RESIST_CONFIG.tankPerDefTier
        : defTier * DOWN_RESIST_CONFIG.otherPerDefTier
    if (roll(state, "enemy") > resistChance && !takeNfCharge(downTarget) && !takeTeamNfShield(state, downTarget)) {
      downTarget.down = true
      downTarget.traitMindblockCheck = undefined
      // EZ 单件、HR+SD 合计最多少等 1 回合
      downTarget.downTurns = Math.max(1, 3 - (downTarget.modFx?.downTurnsCut ?? 0) - (hasSynergy(downTarget, "hr-sd") ? 1 : 0))
      downTarget.taunt = false
      state.downCount += 1
      if (downTarget.modFx?.sdApOnDown && takeTeamTurnOnce(state, "sd:down-ap")) {
        state.ap = Math.min(state.apMax, state.ap + downTarget.modFx.sdApOnDown)
      }
      if (hasSynergy(downTarget, "hr-sd") && takeTeamTurnOnce(state, "hr-sd:down-ap")) {
        state.ap = Math.min(state.apMax, state.ap + 1)
      }
      emit(state, {
        type: "down",
        cardIndex: downSlotIdx,
        cardName: downTarget.name,
      })
      log(
        state,
        `💀 【${downTarget.name}】被「${intent.label}」击倒（DOWN）！（3 回合后自动苏醒，或用治疗抬人/左翼更换替补）`,
      )
    } else {
      log(state, `🛡️ 【${downTarget.name}】凭借坚韧防御扛住了「${intent.label}」的击倒威胁！`)
    }
  }

  if (intent.isChargedUltimate && chargeUnit) {
    chargeUnit.stacks = 0
    chargeUnit.roleText = `蓄力已释放 (0/${chargeUnit.maxStacks ?? 3})`
  }
}

export function endTurn(state: BattleState): string | null {
  if (state.phase !== "player") return "战斗已经结束"

  beginAction(state)
  // SO 摸鱼侠：回合结束若本卡未行动（未倒地且未眩晕），为全队回复 2% 最大生命
  for (const card of state.cards) {
    if (!card.down && !card.acted && !card.statuses.some((s) => s.id === "stun") && card.trait === "so_spinner") {
      healParty(state, Math.round(state.teamHpMax * 0.02), `${card.name}·SO摸鱼`)
    }
  }
  emit(state, { type: "turn", owner: "enemy", round: state.turn })
  state.combo = 0
  const agedEnemy = new Set(state.enemySupports)

  // 1. 敌方 Round 结算
  if (state.enemy.hardControl) {
    const label = state.enemy.hardControl === "sleep" ? "眠咒催眠" : "粉碎击晕"
    state.enemy.hardControl = null
    log(state, `💤 ${state.enemy.name} 处于【${label}】状态，本回合全部行动被作废！`)
  } else {
    for (const intent of state.enemy.intents) {
      if (state.teamHp <= 0 || state.enemy.hp <= 0) break
      executeEnemyIntent(state, intent)
    }

    // 敌方左侧攻击型侧面支援追击
    for (const esup of state.enemySupports) {
      if (state.teamHp <= 0 || state.enemy.hp <= 0) break
      if (esup.kind === "attack" && roll(state, "enemy") <= (esup.procRate ?? 0.5)) {
        const living = aliveCards(state.cards)
        if (living.length === 0) break
        const target = pickOne(state, "enemy", living)
        const magic = esup.element !== "physical"
        const supAtk = esup.atk ?? 450 * BATTLE_STAT_SCALE
        const incomingSup = incomingDamageFactor(state, playerResist(state, target, magic), supAtk, false, target)
        const dmg = Math.max(
          1,
          Math.round(supAtk * (esup.power ?? 0.5) * incomingSup),
        )
        state.teamHp = Math.max(0, state.teamHp - dmg)
        emit(state, {
          type: "damage",
          target: "party",
          amount: dmg,
          cardIndex: state.cards.indexOf(target),
          element: esup.element,
          source: esup.name,
          hpAfter: state.teamHp,
        })
        log(state, `敌方支援【${esup.name}】追击造成 ${dmg.toLocaleString("en-US")} 伤害`)
        applyPartyThorns(state, target)
      } else if (esup.kind === "charge") {
        const maxS = esup.maxStacks ?? 3
        esup.stacks = Math.min(maxS, (esup.stacks ?? 0) + 1)
        esup.roleText = `蓄力层数 (${esup.stacks}/${maxS}) · 可打断`
      } else if (esup.kind === "regen" && !esup.bannedTurns) {
        if (state.enemy.statuses.some((s) => s.id === "heal_block")) {
          log(state, `敌方【${esup.name}】受【治疗阻断】影响未能回复！`)
        } else {
          const raw = Math.round(state.enemy.hpMax * (esup.healPct ?? 0.05))
          const prev = state.enemy.hp
          state.enemy.hp = Math.min(state.enemy.hpMax, state.enemy.hp + raw)
          const gained = state.enemy.hp - prev
          if (gained > 0) {
            log(state, `💚 敌方【${esup.name}】为其回复了 ${gained.toLocaleString("en-US")} 点生命！`)
          }
        }
      }
    }
  }

  // 2. 敌方回合走完：敌我支援持续回合 -1，归零即褪除（防御同为 1 回合，减伤档位本回合结束清零）。
  // 本回合中途新增的敌方支援不计入本次倒计时，从下一个敌方回合开始算
  const expiredPlayer = ageSupports(state.playerSupports)
  for (const unit of expiredPlayer) {
    if (unit.kind !== "defense") {
      log(state, `⌛ 我方侧面支援【${unit.name}】持续时间结束，退场`)
    }
  }
  const expiredEnemy = ageSupports(state.enemySupports, (unit) => agedEnemy.has(unit))
  for (const unit of expiredEnemy) {
    log(state, `⌛ 敌方侧面支援【${unit.name}】持续时间结束，退场`)
  }
  // EZ 单件：本回合手动防御后，下一个敌方回合仍留一点小幅减伤
  if (state.modRuntime) state.modRuntime.ezCarry = state.defenseTier > 0 && teamHasMod(state.cards, "EZ") ? EZ_DEFENSE_CARRY : 0
  state.defenseTier = 0

  // 3. 结算敌方 DOT（燃烧 3% maxHp / 中毒 3% curHp / 流血 1%*stacks maxHp / 诅咒到期 15% curHp；受施法者面板上限约束，且不打醒睡眠）
  const dotDamageMult = 1
  const poisonBoost = playerPoisonBoostMult(state)
  for (const status of state.enemy.statuses) {
    if (state.enemy.hp <= 0) break
    let dot = 0
    if (status.id === "burn") dot = Math.round(state.enemy.hpMax * 0.03 * dotDamageMult)
    else if (status.id === "poison") dot = Math.round(state.enemy.hp * 0.03 * dotDamageMult * poisonBoost)
    else if (status.id === "bleed") dot = Math.round(state.enemy.hpMax * 0.01 * (status.stacks ?? 1) * dotDamageMult)
    else if (status.id === "curse" && status.turns === 1) dot = Math.round(state.enemy.hp * 0.15 * dotDamageMult)

    if (dot > 0 && status.capDamage !== undefined) {
      dot = Math.min(dot, status.capDamage)
    }

    if (dot > 0) {
      state.enemy.hp = Math.max(0, state.enemy.hp - dot)
      emit(state, {
        type: "damage",
        target: "enemy",
        amount: dot,
        element: "wood",
        source: status.name,
        enemyHpAfter: state.enemy.hp,
      })
      log(state, `敌方受到【${status.name}】${dot.toLocaleString("en-US")} 持续伤害`)
    }
    status.turns -= 1
  }
  state.enemy.statuses = state.enemy.statuses.filter((s) => s.turns > 0)

  if (state.enemy.hp <= 0) {
    state.phase = "won"
    emit(state, { type: "won" })
    log(state, `讨伐成功！击败了 ${state.enemy.name}！`)
    return null
  }
  if (checkFleeTrigger(state) && state.enemyFled) {
    return null
  }

  // 若已触发撤退倒计时，经过 1 个敌方完整回合后递减；归零时撤退胜利
  if (state.fleeTriggered && !state.enemyFled && (state.fleeTurnsLeft ?? 0) > 0) {
    state.fleeTurnsLeft = Math.max(0, (state.fleeTurnsLeft ?? 0) - 1)
    if (state.fleeTurnsLeft === 0) {
      state.enemyFled = true
      state.phase = "won"
      emit(state, { type: "won" })
      log(state, state.fleeConfig?.fleeLine ?? `💨 ${state.enemy.name} 趁隙撤退，讨伐胜利！`)
      return null
    }
  }

  // 4. 结算我方队伍 DOT 与每回合回复
  const marathonOnField = state.cards.some((c) => !c.down && c.trait === "marathon_runner")
  for (const status of state.teamStatuses) {
    if (status.id === "burn" || status.id === "poison" || status.id === "bleed") {
      const dotMult = marathonOnField ? 0.75 : 1
      const loss = Math.round(state.teamHpMax * 0.03 * (status.stacks ?? 1) * dotMult)
      state.teamHp = Math.max(0, state.teamHp - loss)
      emit(state, {
        type: "damage",
        target: "party",
        amount: loss,
        element: "dark",
        source: status.name,
        hpAfter: state.teamHp,
      })
      log(state, `队伍受到【${status.name}】${loss.toLocaleString("en-US")} 持续伤害`)
    }
    status.turns -= 1
  }
  state.teamStatuses = state.teamStatuses.filter((s) => s.turns > 0)

  if (state.teamHp <= 0 || aliveCards(state.cards).length === 0) {
    state.phase = "lost"
    emit(state, { type: "lost" })
    log(state, "队伍全灭，讨伐失败")
    return null
  }

  // 上限按"算完治疗量加成之后"的数值卡 4%，叠多张生命脉动也钻不了空子
  const regenPct = Math.min(teamEffectSum(state.cards, "regenPct"), REGEN_TEAM_CAP / (1 + teamEffectSum(state.cards, "healBonus")))
  if (regenPct > 0) {
    healParty(state, Math.round(state.teamHpMax * regenPct), "生息")
  }

  // 马拉松耐力怪：第 5 回合起每回合为全队回复 1.5% 已损生命（同名不叠加）
  if (state.turn + 1 >= 5 && marathonOnField && state.teamHp < state.teamHpMax) {
    const missing = state.teamHpMax - state.teamHp
    healParty(state, Math.max(1, Math.round(missing * 0.015)), "马拉松耐力")
  }

  // 5. 推进到下一回合（Round + 1）
  state.turn += 1
  state.interruptUsedThisTurn = false
  state.hasActedThisTurn = false
  state.swapCooldown = Math.max(0, state.swapCooldown - 1)

  // AP 恢复（§6.2：基础 +2，舞者在场 +1，恐惧 -1，再扣除压制惩罚）
  const dancerBonus = Math.min(1, teamEffectSum(state.cards, "apRegenBonus"))
  const fearPenalty = state.teamStatuses.some((s) => s.id === "fear") ? -1 : 0
  const supApPenalty = suppressionEffects(state).apPenalty
  if (state.modRuntime) state.modRuntime.idleLastTurn = state.ap === 0
  const apGain = Math.max(1, 2 + dancerBonus + fearPenalty - supApPenalty)
  state.ap = Math.min(state.apMax, state.ap + apGain)

  // HD+EZ：上一回合释放辅助 / 治疗技能留下的全队初始 Combo
  if (state.modRuntime) {
    state.combo += state.modRuntime.pendingCombo
    state.maxCombo = Math.max(state.maxCombo, state.combo)
    state.modRuntime.pendingCombo = 0
    state.modRuntime.teamTurnOnce = []
  }
  if (state.traitPendingCombo) {
    state.combo += state.traitPendingCombo
    state.maxCombo = Math.max(state.maxCombo, state.combo)
    state.traitPendingCombo = undefined
  }

  // 卡片状态推进、疲惫记录交接、Down 3回合自动清醒（§7.3）
  for (const card of state.cards) {
    card.acted = false
    card.taunt = false
    if (card.modFx) card.modFirstUsed = false
    if (card.traitPreemptiveThisTurn) card.traitPreemptiveThisTurn = undefined
    if (card.traitPendingComboUsed) card.traitPendingComboUsed = undefined
    if (card.traitMindblockCheck) {
      if (!card.down && !card.statuses.some((s) => s.id === "stun")) {
        card.traitNextTurnDmg = (card.traitNextTurnDmg ?? 0) + 0.02
      }
      card.traitMindblockCheck = undefined
    }
    card.lastTurnSkills = [...card.thisTurnSkills]
    card.thisTurnSkills = []

    if (card.down) {
      card.downTurns = Math.max(0, card.downTurns - 1)
      if (card.downTurns === 0) {
        card.down = false
        if (card.trait === "nf_survivor") {
          card.traitNextActionDmg = 0.08
        }
        emit(state, {
          type: "revive",
          cardIndex: state.cards.indexOf(card),
          cardName: card.name,
        })
        log(state, `✨ 【${card.name}】从 DOWN 状态中恢复清醒！`)
      }
      continue
    }

    for (const st of card.statuses) st.turns -= 1
    card.statuses = card.statuses.filter((st) => st.turns > 0)
  }

  // 若上一轮护盾已被击破，敌方行动结束后回满进入下一轮
  if ((state.enemy.shieldMax ?? 0) > 0 && (state.enemy.shield ?? 0) === 0) {
    state.enemy.shield = state.enemy.shieldMax
  }

  // 生成敌方新一轮意图预告
  refreshEnemyIntents(state)
  state.enemy.buff = Math.max(0, state.enemy.buff - 0.05)

  // 执行我方回合初：侧面支援自动行动 → 迅捷抢攻 → 若仍在 player 阶段则掷灯
  emit(state, { type: "turn", owner: "player", round: state.turn })
  emit(state, { type: "ap", value: state.ap })
  log(state, `—— Round ${state.turn} 开始（AP +${apGain} → ${state.ap}/${state.apMax}）——`)
  runPlayerTurnStartSequence(state)
  if (state.phase === "player") rollCardTriggers(state)

  return null
}

/** 开局偷袭（createBattle 时触发） */
export function runAmbush(state: BattleState, ambush: NonNullable<EncounterDef["ambush"]>) {
  const element = ambush.element ?? state.enemy.element
  const magic = element !== "physical"
  emit(state, {
    type: "cutin",
    actor: "enemy",
    title: state.enemy.name,
    subtitle: `开局偷袭「${ambush.label}」！`,
    element,
  })
  const living = aliveCards(state.cards)
  const target = living.length > 0 ? pickOne(state, "enemy", living) : undefined
  if ((ambush.power ?? 0) > 0 && target) {
    const rawAtk = magic ? state.enemy.int : state.enemy.atk
    const resist = playerResist(state, target, magic)
    const factor = incomingDamageFactor(state, resist, rawAtk, false, target)
    const dmg = Math.max(1, Math.round(rawAtk * ambush.power! * factor))
    state.teamHp = Math.max(0, state.teamHp - dmg)
    emit(state, {
      type: "damage",
      target: "party",
      amount: dmg,
      cardIndex: state.cards.indexOf(target),
      element,
      source: ambush.label,
      hpAfter: state.teamHp,
    })
    log(state, `⚡【偷袭】${state.enemy.name}「${ambush.label}」命中 ${target.name}，队伍承受 ${dmg.toLocaleString("en-US")} 伤害！`)
    if (state.teamHp <= 0) {
      state.phase = "lost"
      emit(state, { type: "lost" })
      log(state, "队伍生命归零，讨伐失败")
      return
    }
  } else {
    log(state, `⚡【偷袭】${state.enemy.name} 发动了「${ambush.label}」！`)
  }
  if (ambush.status) {
    applyEnemyInflictedStatus(state, ambush.status, target)
  }
  if (ambush.apPenalty && ambush.apPenalty > 0) {
    state.ap = Math.max(0, state.ap - ambush.apPenalty)
    emit(state, { type: "ap", value: state.ap })
    log(state, `⚠️ 开局 AP 被偷袭削减 ${ambush.apPenalty} 点（剩余 ${state.ap} AP）`)
  }
  if (ambush.enemyCharge && ambush.enemyCharge > 0) {
    const chargeUnit = state.enemySupports.find((s) => s.kind === "charge")
    if (chargeUnit) {
      const maxS = chargeUnit.maxStacks ?? 3
      chargeUnit.stacks = Math.min(maxS, (chargeUnit.stacks ?? 0) + ambush.enemyCharge)
      chargeUnit.roleText = `蓄力层数 (${chargeUnit.stacks}/${maxS}) · 可打断`
      log(state, `⚠️ ${state.enemy.name} 开局蓄力提升至 ${chargeUnit.stacks}/${maxS} 层！`)
    }
  }
}
