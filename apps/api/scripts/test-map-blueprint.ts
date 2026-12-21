// pnpm test:map-blueprint —— 主线地图蓝图校验（序章、第 1 章）：
// 金字塔拓扑（相邻层 i→i 与 i→i+1）、全部连通、无连续同质战斗、Boss 前没有无条件满血、
// 同层从左到右难度和奖励严格递增、整备点数量。规则见 Design/主线关卡蓝图 v0.1.md。
import assert from "node:assert/strict"

import { BLUEPRINTS, checkBlueprint, type BlueprintContext } from "@choke/shared/expedition/blueprint"
import type { MapDef } from "@choke/shared/expedition/content"

import { BATTLE_CONTENT, WORLD_CONTENT } from "../src/content"

const contextOf = (map: MapDef): BlueprintContext => ({
  map,
  rewards: WORLD_CONTENT.rewards,
  events: WORLD_CONTENT.events,
  battle: BATTLE_CONTENT,
})

const clone = <T>(value: T): T => structuredClone(value)

for (const [mapId, spec] of Object.entries(BLUEPRINTS)) {
  const map = WORLD_CONTENT.maps[mapId]
  assert.ok(map, `缺少地图 ${mapId}`)
  const problems = checkBlueprint(spec, contextOf(map))
  assert.deepEqual(problems, [], `${mapId} 蓝图校验未通过：\n${problems.join("\n")}`)
  console.log(`✓ ${mapId}：${Object.keys(map.nodes).length} 个节点，蓝图校验通过`)
}

// 反例：校验器要能抓到违规，否则上面的通过没有意义
const ch1 = WORLD_CONTENT.maps["story-ch1"]!
const ch1Spec = BLUEPRINTS["story-ch1"]!
const prologue = WORLD_CONTENT.maps["story-prologue"]!
const prologueSpec = BLUEPRINTS["story-prologue"]!

function expectProblem(label: string, spec: typeof ch1Spec, map: MapDef, pattern: RegExp) {
  const problems = checkBlueprint(spec, contextOf(map))
  assert.ok(problems.some((line) => pattern.test(line)), `${label}：应报出 ${pattern}，实际 ${JSON.stringify(problems)}`)
}

{
  // 难度倒挂：把右边精英换成更弱的遭遇
  const broken = clone(ch1)
  const node = broken.nodes["a2l2-1"]!
  assert.equal(node.type, "battle")
  if (node.type === "battle") node.encounter = "jump-1-2-hopper"
  expectProblem("难度倒挂", ch1Spec, broken, /HP 没有严格递增/)
}
{
  // 奖励倒挂：右边的 Boss 换成左边的奖励表
  const broken = clone(ch1)
  const node = broken.nodes["a5l3-2"]!
  assert.equal(node.type, "boss")
  if (node.type === "boss") node.rewards = "story-ch1-boss"
  expectProblem("奖励倒挂", ch1Spec, broken, /奖励/)
}
{
  // Boss 前无条件满血：营地入口只剩回血一个出口
  const broken = clone(ch1)
  broken.nodes["a4l1-1"]!.next = ["a4l1-2"]
  expectProblem("无条件满血", ch1Spec, broken, /无条件满血/)
}
{
  // 孤立节点：断开 a1-4 到 a2l2-1
  const broken = clone(ch1)
  broken.nodes["a1-4"]!.next = ["a2l1-1"]
  expectProblem("拓扑缺边", ch1Spec, broken, /应连到/)
}
{
  // 连续两场战斗
  const broken = clone(ch1)
  broken.nodes["a2l1-1"]!.next = ["a2l2-1"]
  expectProblem("连续战斗", ch1Spec, broken, /连着两场战斗|应连到/)
}
{
  // 序章：关底敌人重复
  const broken = clone(prologue)
  const node = broken.nodes["pm4"]!
  if (node.type === "boss") node.encounter = "slider-wraith-lite"
  expectProblem("敌人重复", prologueSpec, broken, /同一个敌人|HP 没有严格递增/)
}
{
  // 序章：星级预览缺失
  const broken = clone(prologue)
  delete broken.nodes["pm1"]!.lane
  expectProblem("缺少预览", prologueSpec, broken, /缺少 lane 预览/)
}

console.log("✓ 反例全部被抓到")
