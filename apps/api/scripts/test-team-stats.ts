// 出征准备页的减伤要和引擎开局算出来的一样（含替补分摊和敌方攻击力）
import assert from "node:assert/strict"

import { resolveEncounter } from "@choke/shared/battle/content"
import { createBattle, mitigation, playerResist } from "@choke/shared/battle/engine"
import { teamBattleStats } from "@choke/shared/battle/team-stats"
import { createBattleCard } from "@choke/shared/battle/types"

import { BATTLE_CONTENT } from "../src/content"
import { buildRoster, ROSTER_PRESETS } from "./lib/battle-bot"

const encounter = resolveEncounter(BATTLE_CONTENT, "conductor-p1")!
const roster = buildRoster(ROSTER_PRESETS.ch4_7x7!)

for (const bench of [roster.bench, roster.bench.slice(0, 3), []]) {
  const state = createBattle(encounter, roster.field, { seed: "team-stats", apMax: 10, bench })
  const { atk, int } = state.enemy
  const preview = teamBattleStats(
    roster.field.map((c) => createBattleCard(c.face, c.uid, c.cardId)),
    bench.map((c) => createBattleCard(c.face, c.uid, c.cardId)),
    { atk, int },
  )
  const average = (magic: boolean) =>
    state.cards.reduce((sum, card) => sum + mitigation(playerResist(state, card, magic), magic ? int : atk), 0) /
    state.cards.length

  assert.ok(Math.abs(preview.physicalReduction - average(false)) < 1e-9, `物理减伤，替补 ${bench.length}`)
  assert.ok(Math.abs(preview.magicReduction - average(true)) < 1e-9, `魔法减伤，替补 ${bench.length}`)
}

console.log("队伍战斗属性：准备页减伤和引擎开局一致")
